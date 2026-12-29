# Engine integration test plan (synthetic, isolated)

Goal: prove the Base44 side of the engine contract behaves correctly for a machine that is not the
production worker, before a real Rust client is connected. Nothing here claims Rust-to-Base44
integration works; that needs a real client (see the exit criteria at the end).

- Target endpoint: `POST /api/public-routes/engine`
- Contract: `samara.engine.telemetry/1`
- Worker API v5 (`/api/public-routes/worker`) is out of scope and unchanged.
- Production worker `samara-win-01` stays paused; no production job is claimed, reported or settled.

## What is real and what is simulated

| Layer | Status |
|---|---|
| Report validation, contract version, duplicate and ordering rules | **Real** (`src/lib/engine/ingest.js`, `attempts.js`, `telemetry-contract.js`) |
| Cost derivation and completeness labelling | **Real** (`cost-breakdown.js`, `telemetry-contract.js`) |
| Billing views written onto an attempt | **Real** (`attempts.js`) |
| Machine pinning rule and job ownership rule | **Real** (`engineAuthorised`, `evaluateAttempt`) |
| Phase and percentage decisions | **Real** (`job-phases.js`) |
| Entity writes (attempts, jobs) | Simulated in memory |
| Credit ledger rows and account movement | Simulated, mirroring `ledger.server.js` (same planning functions, same idempotency keys, same refusal reasons) |
| HTTP transport, TLS, secret comparison | **Not exercised** by the automated run; probed only for rejection (401) |

The ingestion decision was extracted into `src/lib/engine/ingest.js` so the endpoint and the synthetic
run call the same code. The endpoint keeps authentication (secret comparison, pinning, action routing)
and all database work; it no longer contains any decision logic of its own.

## Fixtures

- Customer: `synthetic-customer-1` (`synthetic@example.invalid`), balance 5 credits.
- Machine: `synthetic-win-01`, engine version `rust-synthetic-0.1.0`, contract version 1.
- Project: `synthetic-project-1` (identifier only, no record).
- Jobs: `synthetic-job-1` (`ai_edit`, completes), `synthetic-job-2` (`ai_edit`, fails),
  `synthetic-job-3` (`final_render`, stops part way and reports `partial`).
- No fixture contains a token, and the harness cannot read `ENGINE_TOKEN`.

## Coverage against the ten requirements

| # | Requirement | How it is exercised | Test |
|---|---|---|---|
| 1 | Synthetic registration and machine identification | Machine id pinned; a foreign `engine_id` is refused 403; a job held by another machine refuses telemetry 403 | 1 |
| 2 | Contract retrieval and version compatibility | Descriptor fetched; version 1 accepted; version 2 refused 422 with `unsupported_contract_version`; nothing stored | 2 |
| 3 | Synthetic job assignment and status | `status` action returns the retry chain; `ack` says stop only for a terminal job; unknown job 404; foreign project 422 | 3 |
| 4 | Attempt creation and retry handling | One row per attempt id; retries numbered by the engine's own `attempt_number`; `previous_attempt_id` preserved | 4 |
| 5 | Progress from genuine stage information | Stage to phase mapping; no percentage for a queued job; the machine's own number kept | 5 |
| 6 | Telemetry ingestion and validation | Complete report stored with `complete`; estimated field stays `estimated` and the cost is not `telemetry_complete`; malformed report 422 | 6 |
| 7 | Duplicate and out-of-order rejection | Identical replay `duplicate_report`; earlier `completed_at` `out_of_order_report`; terminal outcome lock 409 | 7 |
| 8 | Idempotent completion and error reporting | One settlement for the job; restart recorded without a second charge; failure releases; `partial` never chargeable | 8 |
| 9 | Credit reservation and settlement simulation | Hold leaves the balance untouched; settlement takes it once; failure releases; no-credit customer refused | 9 |
| 10 | Operator diagnostics for the lifecycle | Steps, attempts, retry chains, billing and cost states in one snapshot | 10 |

## Security rules the run must satisfy

- The accepted response carries only `accepted`, `superseded`, `attempt`, `job_status`, `job_retry`
  and `contract`. No customer email, user id, project id, balance or reserved amount is returned.
- No secret appears in the harness, the ingestion module or any assertion.
- The endpoint still refuses a request without the configured token (verified live: 401).
- The engine cannot claim, complete, fail or cancel a job: only the job's own state moves credits.

## Isolation and production safety

- No database record is created or changed by the synthetic run.
- No production job, project, media, payment or retention record is read or written.
- `samara-win-01` remains paused; the queued production job remains queued.

## Exit criteria

The synthetic run passing proves the control plane, not the integration. Integration is only proven
when **all** of the following are recorded in `ENGINE-INTEGRATION-RESULTS.md`:

1. A real client, on a machine that is not the production worker, authenticates with its own token and
   receives 401 for a wrong one.
2. It fetches the contract and reports its own `engine_id` and `engine_version`.
3. It completes one synthetic job end to end with telemetry that is stored and visible to the operator.
4. A replay from that client is refused and a retry is numbered correctly.
5. The synthetic customer's ledger shows exactly one charge, or none when the job failed.
