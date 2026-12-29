# Engine integration results (synthetic, isolated)

Run: 29 December 2026, 17:31 Europe/Moscow. Environment: Base44 sandbox dev server for the endpoint
probe, the app's Node test runner for the suite, `vite build` for the bundle.

**Verdict: the control plane is verified for a synthetic engine. Rust-to-Base44 integration is NOT yet
proven.** No real client has authenticated, and no report has travelled over HTTP with a valid token.
The exit criteria in `ENGINE-INTEGRATION-TEST-PLAN.md` are still open.

## 1. What was executed

| Command | Result |
|---|---|
| `node --test tests/*.test.js` | **257 tests, 257 passing, 0 failing** (248 before the hardening pass, +9 new) |
| `node --test tests/engine-synthetic-integration.test.js` | **24 of 24 passing** |
| `npm run build` | **clean**, no errors |
| `POST /api/public-routes/engine` with an invalid token | **401** `{"error":"unauthorized"}` (301 ms) |
| `POST /api/public-routes/engine` with no token | **401** `{"error":"unauthorized"}` (62 ms) |

The two HTTP probes use a deliberately wrong token and no token. The real credential was never sent,
printed or embedded, so the accepted path over HTTP is **not** covered by this run.

## 2. The synthetic lifecycle, as executed

One isolated customer (`synthetic-customer-1`, 5 credits), one machine (`synthetic-win-01`,
`rust-synthetic-0.1.0`), three synthetic jobs. The full transcript, in order:

| # | Step | HTTP | accepted | reason |
|---|---|---|---|---|
| 1 | attempt 1 while the job is still running | 200 | true | |
| 2 | attempt 2 after completion | 200 | true | |
| 3 | identical replay of attempt 2 | 200 | false | `duplicate_report` |
| 4 | out of order report for attempt 2 | 200 | false | `out_of_order_report` |
| 5 | attempt 2 rewritten as failed | 409 | false | `attempt_outcome_locked` |
| 6 | third attempt reported after the job completed | 200 | true | |
| 7 | same attempt id after an engine restart | 200 | true | |
| 8 | report from an unauthorised machine id | 403 | – | `engine_not_authorised` |
| 9 | report for a job that does not exist | 404 | – | `unknown_job` |
| 10 | report naming another customer project | 422 | – | `project_mismatch` |
| 11 | failed attempt releases the hold | 200 | true | |
| 12 | partial attempt on a failed job | 200 | true | |

## 3. Diagnostics snapshot at the end of the run

Account: balance **4**, reserved **0**, available **4**, spent **1**.
Ledger: **6 rows**, held **0**, charged **1**, refunded **0**.

| Job | Kind | Final status | Phase | Percent | Charged |
|---|---|---|---|---|---|
| `synthetic-job-1` | ai_edit | completed | ready | 100 | 1 |
| `synthetic-job-2` | ai_edit | failed | failed | 20 | 0 |
| `synthetic-job-3` | final_render | failed | failed | 55 | 0 |

| Attempt | Outcome | Completeness | Duplicates | Restart | Cost basis | Billing | Reconciliation |
|---|---|---|---|---|---|---|---|
| job-1 / attempt-1 | completed | complete | 0 | false | flat | held | none |
| job-1 / attempt-2 | completed | complete | 1 | false | flat | settled | settle |
| job-1 / attempt-3 | completed | complete | 0 | true | flat | settled | none |
| job-2 / attempt-1 | failed | partial | 0 | false | flat | released | release |
| job-3 / attempt-1 | partial | complete | 0 | false | flat | released | release |

Three jobs, three holds, **one charge**. The percentages are the numbers the machine reported, and a
queued job has none.

## 4. What changed in the code

- **New** `src/lib/engine/ingest.js`: the ingestion decision (validation, pinning rule, disposition,
  cost, billing view, record and response shape) as pure functions.
- `src/routes/api/public-routes/engine.js`: the attempt path now calls that module instead of holding
  its own copy. Authentication is unchanged: the same `sameSecret` comparison, the same
  `ENGINE_TOKEN` lookup, the same 503/401, the same pinning rule (moved to `engineAuthorised` so the
  harness can use it), the same action routing.
- **New** `src/lib/engine/synthetic/scenario.js`: the synthetic world, its simulated ledger and the
  scripted run.
- **New** `tests/engine-synthetic-integration.test.js`: 15 tests over the ten requirements plus three
  security and drift guards.
- **New** `ENGINE-INTEGRATION-TEST-PLAN.md`, `docs/engine-onboarding.md`, this file.
- **Hardened** (section 8): `src/lib/engine/ingest.js`, `src/lib/engine/attempts.js`,
  `src/lib/commerce/reconcile.server.js`, the endpoint's attempt path and the synthetic world —
  mandatory attempt numbering and a settlement gate that requires a verified final output. 9 tests
  added to `tests/engine-synthetic-integration.test.js`, 1 updated in `tests/engine-attempts.test.js`.

Worker API v5 was not opened. `tests/engine-synthetic-integration.test.js` asserts that it holds no
ingestion, telemetry-contract or attempt references.

## 5. Findings

**a. Retry numbering (fixed in the hardening pass, section 9).**
The number is now mandatory and validated against the job's chain, so the fallback to the worker's
counter no longer exists and a chain cannot read 1, 1, 1.

**b. Machine pinning is checked before the report is parsed.**
A malformed report carrying a foreign `engine_id` returns `403 engine_not_authorised`, not `422`. That
ordering is deliberate: an unauthorised machine learns nothing about the validator. Worth knowing when
reading logs.

**c. A terminal outcome is locked per attempt.**
A completed attempt cannot be rewritten as failed: `409 attempt_outcome_locked`. Correct work after a
terminal outcome must use a new `attempt_id`. This is what prevents a "correction" from turning a
settled job into a refund.

**d. Partial output on a completed job (fixed in the hardening pass, section 9).**
This used to settle because money followed the job. Settlement now requires the engine's own verified
final output, so a `partial`, `interrupted` or `unverified` outcome releases the hold even when the
worker marked the job completed. The guarantee no longer depends on the worker's own rule.

**e. The accepted path over HTTP is untested by this run.**
Everything above runs the same decision code the endpoint runs, but not through the endpoint. Only
rejection (401) was probed live, because sending the real token is not something this run may do.

## 6. Proven and not proven

Proven:
- Validation, contract version gating, pinning, job ownership, duplicate and ordering rejection.
- Attempt storage shape, retry chains, restart detection, terminal outcome locking.
- Cost derivation with measured, estimated, unavailable and not-applicable distinctions preserved.
- Exactly one charge per completed job; holds released on failure; no charge without a hold.
- The engine cannot move a job's lifecycle, and no customer record beyond the named job is exposed.

Not proven:
- Any real Rust client authenticating, or any report arriving over HTTPS with a valid token.
- The endpoint's success response as actually serialised by the runtime (only the same object the
  synthetic run asserts).
- Ledger writes against the database (the ledger is simulated here; the real one is covered by the
  existing commercial suite and by `docs/billing-lifecycle.md`).
- Behaviour under concurrent reports for the same attempt, which needs a real database.
- Local transcription, model decisions and rendering: no engine binary ran.

## 7. Production safety for this run

Confirmed by a live read at the end of the run: worker `samara-win-01` **paused**, production job
`6b32cb36072ae96e4784e085` **queued with 0 attempts**, **0** `ProcessingAttempt` records in the
database, project `test 1` untouched. No payment provider was contacted, no retention run was
executed, and the synthetic run created no database record of any kind.

## 8. Hardening pass, before the first real client

Applied 29 December 2026, 17:44 Europe/Moscow, on the synthetic path only. Worker API v5, the engine
authentication (token, constant-time comparison, `ENGINE_ID` pinning) and the endpoint's action set are
unchanged.

### Fix 1 — attempt numbering is mandatory and authoritative

- `attempt_number` is now a required contract field. A report without it, or with a non-integer or a
  number below 1, is refused with `422 invalid_report` and `attempt_number_required` /
  `attempt_number_invalid`. Nothing is stored.
- The number is validated against the job's own chain: expected is one more than the highest number
  already stored for that job.
  - a number another attempt owns → `409 attempt_number_in_use`
  - a number that skips ahead → `409 attempt_number_out_of_sequence`
  - a number behind the chain and unused → `409 out_of_order_report`
  - an existing attempt reported under a different number → `409 attempt_number_locked`
- Every refusal carries `expected_attempt_number`, so a client can correct itself instead of guessing.
- A restart does not reset the chain: the same `attempt_id` after a restart is one attempt marked
  `restart_detected`, while an old number under a new id is refused.
- Idempotent replay is preserved and is checked **before** the sequence: a byte-identical replay of an
  old attempt still returns `200 duplicate_report` rather than looking out of sequence.

### Fix 2 — a completed job alone can no longer settle

- New `outputDisposition` distinguishes `complete`, `partial`, `interrupted`, `failed`, `unverified`
  and `unknown`. `complete` means the engine reported outcome `completed` **and** a measured output
  duration above zero.
- Settlement now requires `complete`. `reconcileJob` takes a `settlementGate`; when a completed job's
  gate is closed, the hold is released (`released: partial output`, `interrupted output`,
  `failed output`, `final output not confirmed`) instead of charged.
- A job that already settled is untouched: reconciliation returns `already_charged`, so a later or
  duplicate report can neither re-charge nor refund it. Asserted directly.
- The attempt record and the engine response both carry `output_disposition` and
  `billing.settlement_blocked`, so the operator and the client see why nothing was charged.

### Remaining limitations

- **A true simultaneous double-claim is not closed in code.** Two reports computed against the same
  snapshot can both pass the sequence check; a database unique index on (job, attempt_number) would be
  the real guard, and the entity layer does not offer one. What is guaranteed regardless is that the
  money cannot move twice: the settlement key makes a second charge a no-op. Test 14 asserts both
  halves.
- The gate reads the output duration as the evidence of a delivery. An engine that reports a measured
  output duration for a file it did not actually upload would still settle; the upload itself is
  verified by worker API v5, not here.
- Releasing on `unverified` means an honest engine that omits `output_duration_seconds` is not paid for
  a job it did finish. That is deliberate: the contract already requires the field for a measured cost,
  and the alternative is billing on a word.
- Still unproven: any real Rust client, the accepted path over HTTPS with a valid token, and concurrent
  reports against the real database.

## 9. Next step

Create one synthetic customer and one synthetic job, connect an isolated client on a non-production
machine following `docs/engine-onboarding.md`, and record the seven checklist items here. Until then,
the integration remains unproven.
