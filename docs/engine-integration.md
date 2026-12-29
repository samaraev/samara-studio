# Engine integration

How Base44, the local engine and Tigris fit together, and the exact boundary between them.

## 1. Roles

| Component | Owns | Never does |
|---|---|---|
| Base44 (this app) | Customers, projects, credits, orders, job queue, lifecycle, telemetry records, delivery links | Media processing, transcription, rendering |
| Tigris | Source media and rendered output, signed URLs | Anything with business meaning |
| Local engine (`C:\SamaraStudio-v1`) | Analysis, transcription, editorial reasoning, rendering, quality control | Customer records, balances, orders, direct database access |

The engine has no database credential and no session. It has one machine token and four actions.

## 2. What already exists and is unchanged

Worker API v5 at `/api/public-routes/worker` (`x-worker-token` + `WORKER_ID` pin) keeps its full
contract: `poll`, `claim`, `progress`, `complete`, `fail`, `cleanup`, `log`, `media_url`,
`output_session`, `output_part`, and multipart upload. Authentication, claim filtering, the lease, the
lifecycle state machine and the diagnostic path were **not modified** in this phase. The audit page
and `docs/worker-api-contract-v5` content still describe that surface.

The engine reports telemetry through a separate endpoint, so the worker contract stays frozen.

## 3. Credentials

| Secret | Used by | Purpose |
|---|---|---|
| `WORKER_TOKEN` | worker API | Job lifecycle credential |
| `WORKER_ID` | worker API | Pins the queue to one machine |
| `ENGINE_TOKEN` | engine telemetry route | Machine credential for telemetry |
| `ENGINE_ID` | engine telemetry route | Optional pin: report `engine_id` must match |
| `S3_*` | server only | Tigris access, never handed to the engine |

The engine receives Tigris **signed URLs** from the worker API, never bucket credentials. No secret is
returned in a browser response, written to a log, or embedded in a document.

## 4. Sequence of one job

```
engine            Base44                                   Tigris
  |  POST worker  {action:"claim", job_kind:"ai_edit"}         |
  |---------------------------------------------------------->|
  |<---- job + signed media urls ----------------------------|
  |  GET source (signed url) -------------------------------------->|
  |  POST worker {action:"progress", stage:"transcribing"}     |
  |---------------------------------------------------------->|
  |  ... analyse, plan, render ...                             |
  |  POST worker {action:"output_session"} -> part urls        |
  |<----------------------------------------------------------|
  |  PUT parts ---------------------------------------------------->|
  |  POST worker {action:"complete", edl, output}              |
  |---------------------------------------------------------->|
  |  POST engine {action:"attempt", report:{...}}              |
  |---------------------------------------------------------->|
  |<---- {accepted, completeness, cost, billing} -------------|
  |  POST worker {action:"cleanup", jobId}                     |
  |---------------------------------------------------------->|
```

Two rules make this safe:

1. **Lifecycle belongs to the worker API.** Telemetry can never complete, fail or cancel a job. A
   report that says `completed` for a job that is still `rendering` changes nothing about the job.
2. **Money belongs to reconciliation.** The report is evidence, not a trigger. Reconciliation reads
   the job's own status and its ledger rows, so a replayed or duplicated report cannot settle twice.

## 5. Engine responsibilities at each stage

| Stage | Report |
|---|---|
| Claimed | nothing yet; the worker API records `attempts` and `claimed_at` |
| Progress | `progress` with a `stage` string the customer can read (`transcribing`, `planning`, `rendering`, `verifying`) |
| Complete | `complete` with the EDL and output; then one `attempt` report with `outcome: "completed"` |
| Failed | `fail` with `retry` true or false; then one `attempt` report with `outcome: "failed"` and an `error_category` |
| Cancelled by the operator | `ack` returns `stop: true`; stop work, report `outcome: "cancelled"`, then `cleanup` |
| Restart mid-attempt | reuse the same `attempt_id`, send the new `engine_version`; Base44 records `restart_detected` and does not bill again |

## 6. Error handling the engine should implement

- Treat `401` as a configuration fault: do not retry in a loop.
- Treat `422 invalid_report` as a client bug: log the returned `errors[]` and fix the payload.
- Treat `409` as final for that report: do not resend it.
- Treat `200 {"accepted":false,"duplicate":true}` as success: the report was already recorded.
- Retry `5xx` with exponential backoff, at most three times, reusing the same `attempt_id`.

## 7. What the engine must not do

- Read or write any Base44 entity directly. There is no database endpoint and no shared credential.
- Send media, transcripts or timelines to the telemetry endpoint.
- Ask for a customer email, balance or order.
- Assume a report changes the job. Read `job_status` from the response instead.

## 8. Compatibility policy

The telemetry contract is versioned (`samara.engine.telemetry/1`). The worker API is v5 and frozen.
A new engine release must send the version it speaks; an unknown version is refused, not reinterpreted.

## 9. Remaining integration work

1. Set `ENGINE_TOKEN` (and optionally `ENGINE_ID`) in app secrets and in the engine config.
2. Implement the `attempt` call in the Rust client with the field names in
   `docs/engine-telemetry-contract.md`.
3. Agree the engine's `stage` vocabulary so customer phases map cleanly (`transcribing`, `planning`,
   `rendering`, `verifying`).
4. Prove one real job end to end on the Windows machine, with telemetry, then a second customer to
   prove isolation.
5. Only after that: consider usage-based pricing (`docs/processing-cost-model.md`).

Until steps 1 and 2 are done, the telemetry route answers `503 engine_token_not_configured`, which is
the correct and visible state.
