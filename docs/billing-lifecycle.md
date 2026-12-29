# Billing lifecycle

The complete life of a credit, from reservation to settlement, release or refund, and the guards that
make repeats harmless.

Implementation: `src/lib/commerce/credits.js` (pure arithmetic), `ledger.server.js` (posting),
`billing.js` (the decision), `reconcile.server.js` (the only caller that moves money).

## 1. Model

```
balance   = credits the customer owns
reserved  = credits held against running jobs
available = balance - reserved
spent     = lifetime credits taken
refunded  = lifetime credits returned
```

A hold never reduces `balance`. Only settlement does.

## 2. The single billing event

`processing_completed`. Nothing else charges:

| Operation | Chargeable |
|---|---|
| `ai_edit`, `final_render`, `rerender` | yes |
| upload, source validation, timeline edit, editor save, version restore | no |
| preview review, download, delivery retention | no |
| diagnostic | no |
| job cancel | no |

## 3. Decision table

`billingDecision()` is pure and is the only place the rules live.

| Job kind | Job status | Ledger already has | Action |
|---|---|---|---|
| not chargeable | any | any | `none` (`free_operation`) |
| chargeable | active | no hold | `hold` |
| chargeable | active | hold | `none` (`hold_active`) |
| chargeable | completed | no charge, hold | `settle` |
| chargeable | completed | charge | `none` (`already_charged`) |
| chargeable | completed | no hold | `none` (`no_hold`) |
| chargeable | failed | hold, no charge | `release` |
| chargeable | failed | charge, no refund | `refund` |
| chargeable | failed | charge + refund | `none` (`already_refunded`) |
| chargeable | cancelled | hold, no charge | `release` |
| chargeable | cancelled | charge, no refund | `refund` |

With `enforce_token_balance` off, `hold` and `settle` are refused, but `release` and `refund` still
run, so switching charging off never strands a customer's credits.

## 4. Idempotency

Every posting carries a key derived from the job, so a retry is a no-op:

| Row | Key |
|---|---|
| reserve | `hold:job:<jobId>` |
| spend | `settle:job:<jobId>` |
| release | `release:job:<jobId>` |
| refund | `refund:job:<jobId>` |

Consequences:

- A job can be held once, settled once, released once and refunded once.
- Ten attempts, ten replayed telemetry reports or ten page loads cannot add a second row.
- The keys are job-scoped, not attempt-scoped: a retry that produces a second attempt is still one job.

## 5. Engine-specific scenarios

| Scenario | Behaviour |
|---|---|
| Telemetry arrives for a completed job | Reconciliation settles once, capped at the hold |
| Telemetry replayed | `duplicate_report`; no billing call is made at all |
| Telemetry older than the stored report | `stale`; ignored |
| Attempt reports `failed` while the job is still active | Job state wins; nothing moves |
| Attempt reports `completed` while the job is still active | Job state wins; nothing moves |
| Partial completion | Never `measured`, never charged as completed; the job ends failed and the hold is released |
| Engine restart inside one attempt | Recorded as `restart_detected`; the job still has one charge at most |
| Retry after failure | New attempt, same job, same keys: at most one settlement ever |
| Cancelled by the operator | Hold released immediately by `cancelRenderJob` |
| Charged job later fails | Refunded once, keyed on the job |

## 6. What a customer sees

Balance, reserved and available in credits; a ledger of purchases, spends, refunds and adjustments;
never a technical token count. Editing, previews and downloads do not appear as charges because they
are not chargeable operations.

## 7. Verification status

Covered by tests (`tests/engine-lifecycle.test.js`, `tests/credits-reservation.test.js`,
`tests/commercial-lifecycle.test.js`, `tests/engine-synthetic-integration.test.js`), which run the real
pure rules against a simulated ledger: hold once, settle once, release on failure, release on cancel,
refund once, partial never charged, free operations never charged, retries and replays harmless.

**Settlement gate.** A job marked `completed` by the worker is not proof of a delivered video. Two
independent checks decide: the engine's own outcome (`complete` requires outcome `completed` with a
measured output duration) and the output evidence (an object storage confirms, plus the engine's own
post-render probe of that file). `partial`, `interrupted`, `failed` and `unverified` all release the
hold instead, so a partial run costs nothing even when the worker marked the job completed. A job that
already settled is never revisited: reconciliation returns `already_charged`, so a later report cannot
refund or re-charge it.

**Not verified end to end:** an actual hold and settlement on a real job. The production worker is
paused and no job was created, claimed or processed, so no real ledger row was produced by this phase.

## 8. Known limits

- No atomic multi-row posting: a crash between two postings is corrected by rerunning reconciliation,
  which is safe because of the keys, not because of a transaction. See §9 for how that rerun happens.
- Holds are capped by the configured amount; usage pricing can never exceed them.
- Credit expiry exists as configuration but is not enforced at runtime.
- Reconciliation is event-driven (job creation, cancellation, a customer or operator opening a view,
  the operator's recovery sweep on the processing screen) plus manual from the operator screen. There
  is no scheduler, so a crash on a machine nobody opens again is repaired when someone next looks.

## 9. Crash recovery

The billing window is three steps: write the attempt record, reconcile the job, write the billing back
to the attempt. A process that dies between them leaves an accepted attempt nobody finished, and a hold
that may or may not have moved. `src/lib/engine/recovery.js` (pure) plans the repair and
`recovery.server.js` performs it.

The repair is not a second lifecycle. It re-runs the same `reconcileJob` from the same stored verdict,
under the policy in force now, and the ledger's job-scoped keys make a repeated movement a no-op. It
never writes a ledger row itself, never changes a job, and never re-probes storage: an attempt that was
recorded as unverified stays unverified, so a file appearing later cannot turn a release into a charge.

| Attempt state | What the sweep does |
|---|---|
| already reconciled | nothing |
| job still running | nothing; the hold is reported with its age and flagged stale past 10 minutes |
| job terminal | reconcile: settle if the recorded gate is open, release if it is closed |
| job missing (orphan) | marks the record rejected so the number is freed; credits are not touched |
| job not chargeable | marks it reconciled; credits are not touched |
| two accepted records on one number | the same total order the endpoint uses keeps one; the losers are rejected |
| conflict containing a settled record | nothing; reported to the operator instead of resolved |

Guarantees: at most one settlement per job, at most one release per job, no rewrite of a settled or
released movement, and a second sweep after a restart finds nothing to do. Not guaranteed: that the
sweep runs promptly (it is event-driven, see §8), that an orphan's customer-facing hold is returned by
the sweep alone (the job row is what the ledger keys against, so it needs an operator), or that a
concurrent write is impossible rather than resolved afterwards (see `docs/engine-recovery.md`).
