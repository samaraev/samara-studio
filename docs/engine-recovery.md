# Engine recovery: what it guarantees, and what it cannot

How an accepted attempt that never finished billing is repaired, and an honest account of the parts
the platform does not provide.

Implementation: `src/lib/engine/recovery.js` (pure plan), `src/lib/engine/recovery.server.js` (the
sweep), `src/lib/engine-recovery-fns.js` (operator action), `src/components/processing/RecoveryPanel.jsx`
(visibility). Entry points: the processing screen's own load, its **Run recovery** button, and nothing
else.

## 1. The window

A report is handled in three steps:

```
1. validate and decide            (pure, no writes)
2. write the ProcessingAttempt    status accepted
3. reconcile the job              hold / settle / release, keyed by job id
4. write the billing back         billing.reconciled = true
```

A process that dies after 2 has an attempt nobody finished. A process that dies after 3 has moved
credits and left the record silent about it. Both are repaired by the same sweep, because the ledger
is the authority and every movement is idempotent.

## 2. What the sweep does

It loads accepted attempts, their jobs and those jobs' ledger rows, plans the repair, then executes it.
The plan is a pure function of the loaded records, so the same records always produce the same answer.

| Attempt | Action | Effect on credits |
|---|---|---|
| `billing.reconciled = true` | none | none |
| job still active | none, hold reported with age | none |
| job terminal | `reconcileJob` with the recorded gate | settle or release, once |
| job missing | record rejected, `reconciled` | none |
| job not chargeable | record reconciled | none |
| duplicate attempt number | one winner, losers rejected | only the winner can settle |

The gate is rebuilt from `attempt.evidence` — the verdict stored at ingestion — under the policy in
force now. Storage is not probed again, so the sweep cannot upgrade an unverified output, and an
operator who switches `output_verification` back to `required` gets a stricter gate on the next sweep,
never a looser one.

## 3. Guarantees

1. **At most one settlement per job.** `settle:job:<id>` exists or it does not; a second attempt finds
   it and reports `already_charged`.
2. **At most one release per job.** `release:job:<id>`, same mechanism.
3. **No rewrite of a settled or released movement.** The sweep never posts directly and never edits a
   `TokenTransaction`; a conflict containing a settled record is reported, not resolved.
4. **Idempotent across restarts.** The sweep holds no state between runs. A second run after a restart
   finds `reconciled = true` and does nothing; the tests assert the row count is unchanged.
5. **A valid retry is never blocked by an abandoned attempt.** The retry chain counts accepted
   attempts, and an orphan is retired so its number returns to the chain.
6. **Holds are visible.** Any attempt whose job is still active keeps its hold, and the sweep reports
   it with its age and a stale flag past ten minutes.
7. **The sweep cannot change a job.** It reads `RenderJob` and never writes it, so worker API v5 keeps
   sole ownership of the lifecycle.

## 4. What is not guaranteed

- **Atomic uniqueness.** The entity layer offers no unique constraint and no multi-row transaction.
  Two simultaneous reports for the same number can both be written; the outcome is then arbitrated
  deterministically after the write (`attempt-slot.js`) and repaired by the sweep if the loser's
  rejection was lost. The money is safe either way — only one record can reach a settlement key — but
  the duplicate row is a possibility the platform cannot exclude at write time. This is stated, not
  papered over: no atomic database uniqueness is claimed because none is implemented.
- **Promptness.** There is no scheduler. The sweep runs when the processing screen loads, when the
  operator presses Run recovery, and never on its own. A crashed attempt on an app nobody opens stays
  unreconciled, and its hold stays reserved, until someone looks.
- **A missing job's hold.** If the `RenderJob` row is gone, the ledger keys still exist but the sweep
  has no job to reconcile against, so it retires the attempt and leaves the hold for an operator
  adjustment. Deleting jobs is not part of the normal flow, so this is a repair case, not a daily one.
- **Storage truth.** The sweep trusts the verdict recorded at ingestion. If the object was there then
  and is gone now, the settlement already recorded stands; the sweep does not reverse a completed
  charge, because reversing a settled movement is an operator decision, not an automatic one.
- **Concurrency across two sweeps.** Two sweeps running at once both compute the same plan and both
  call the same keyed reconciliation, so the ledger still moves once. They may both write the attempt
  record; the last write wins and both say `reconciled`.

## 5. Operating it

- The processing screen runs a bounded sweep (10 attempts) on every load and shows checked, pending,
  stale holds and held credits.
- **Run recovery** processes up to 25 attempts on demand and returns what it applied.
- A blocked conflict is shown with its reason; it means a settled record shares a number with another
  record, and it needs a human decision.

## 6. Verification

`tests/engine-recovery.test.js` covers crash after acceptance, crash after the ledger moved but before
the billing write-back, restart and repeat sweeps, a release that must not repeat, recovery after a
failed storage verification in both directions, a retry after an abandoned attempt, an orphan job,
duplicate slots left by a crash, a settled conflict that must not be rewritten, stale-hold visibility,
and the source-level rule that the sweep writes no job and no ledger row. All of it is synthetic: the
entity writes and the ledger are in memory, so the tests prove the rules, not a real database.
