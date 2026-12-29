# Customer platform handover

Last updated: 29 December 2026, phase 3 (local engine metering and integration contract).
Application: https://samara-edit-flow.base44.app

Production safety for this phase: worker `samara-win-01` stayed paused, job
`6b32cb36072ae96e4784e085` stayed queued at attempts 0, project `test 1` was not touched, no job was
created, claimed or processed, no media was uploaded or deleted, no payment provider was connected, no
live billing was activated, no retention deletion ran, and worker API v5 authentication, claim logic
and lifecycle state machine were not modified.

Status labels: **implemented and tested** · **implemented, not exercised against a real engine** ·
**simulated** · **pending**.

---

## 1. What this phase added

1. A versioned telemetry contract (`samara.engine.telemetry/1`) with four value kinds, so a missing
   number is never mistaken for a zero.
2. An authenticated engine endpoint with four actions, which cannot claim, complete, fail or cancel a
   job and cannot read customer data.
3. Attempt storage (`ProcessingAttempt`, admin-only) with replay, ordering, restart and retry rules.
4. Telemetry-driven cost calculation with a stored, auditable breakdown, while flat pricing stays the
   default and no rate is configured.
5. Customer phases derived from the job, with no invented percentages.
6. An operator diagnostics screen at `/engine`.
7. 49 new contract tests.

## 2. Contract version and schema

Contract: `samara.engine.telemetry/1`, version `1`, only supported version.

Fields (30, each with a kind): identity (`job_id`, `project_id`, `attempt_id`, `engine_version`,
`engine_id`), timing (`started_at`, `completed_at`), source (`source_duration_seconds`,
`source_width`, `source_height`, `source_fps`, `audio_duration_seconds`), content
(`speakers_detected`), workload (`analysis_seconds`, `transcription_seconds`, `vision_seconds`,
`editorial_seconds`, `render_seconds`, `gpu_seconds`, `cpu_seconds`, `model_calls`), resources
(`peak_vram_mb`, `peak_ram_mb`), models (`models[]`), output (`output_duration_seconds`,
`output_width`, `output_height`, `output_fps`), outcome (`outcome`, `error_category`,
`error_message`), retry (`attempt_number`, `max_attempts`, `previous_attempt_id`).

Kinds: `measured`, `estimated`, `unavailable`, `not_applicable`. Full table with accepted JSON paths in
`docs/engine-telemetry-contract.md`.

## 3. Files created

| File | Purpose |
|---|---|
| `src/lib/engine/telemetry-contract.js` | Contract version, field specs, normalisation, completeness, fingerprint |
| `src/lib/engine/attempts.js` | Disposition, replay, ordering, restart, retry chain, billing view |
| `src/lib/engine/cost-breakdown.js` | Telemetry to auditable cost, snapshot, completeness wording |
| `src/lib/engine/job-phases.js` | Customer phases and reported-percentage rule |
| `src/lib/engine-fns.js` | Operator reads: overview and attempt detail |
| `src/routes/api/public-routes/engine.js` | Engine endpoint: `contract`, `attempt`, `status`, `ack` |
| `src/routes/_authed/engine.jsx` | Operator diagnostics screen |
| `src/components/engine/AttemptsTable.jsx` | Attempt list with completeness, cost, billing |
| `src/components/engine/AttemptDetail.jsx` | One attempt: telemetry, cost breakdown, billing, models, errors |
| `base44/entities/ProcessingAttempt.jsonc` | Attempt storage, admin-only RLS |
| `tests/engine-telemetry.test.js` | 14 contract tests |
| `tests/engine-attempts.test.js` | 15 ordering and replay tests |
| `tests/engine-cost.test.js` | 12 cost tests |
| `tests/engine-lifecycle.test.js` | 8 lifecycle and phase tests |
| `docs/engine-telemetry-contract.md`, `docs/engine-integration.md`, `docs/processing-cost-model.md`, `docs/billing-lifecycle.md` | Documentation |

## 4. Files modified

- `src/lib/commerce/cost-model.js`: transcription, vision and editorial rates; `output_multiplier`.
  Defaults keep every existing figure identical.
- `src/components/project/ProgressStages.jsx`: phases instead of the old stage list; percentage only
  when the machine reported one; explicit failed/cancelled state.
- `src/components/shell/AppShell.jsx`: engine link for operators.
- `src/lib/i18n/dictionary.js`: phase labels, engine labels, in English and Russian.
- `docs/commercial-system.md`, `docs/remaining-work.md`: this phase's additions.

## 5. Security decisions

- **A second machine credential, not the worker's.** `ENGINE_TOKEN` is separate from `WORKER_TOKEN`, so
  telemetry access can be revoked without touching the job lifecycle. Optional `ENGINE_ID` pins it.
- **Constant-time token comparison.** A wrong token cannot be discovered by timing it.
- **No customer data on the engine surface.** The endpoint returns attempt summaries and job status
  only. It never returns project names, media, transcripts, balances or emails.
- **Telemetry cannot change a job.** No status, stage, progress or completion is written by this route;
  lifecycle stays with worker API v5.
- **Money never moves from a report.** Billing calls the same reconciliation used everywhere else, which
  reads the job and its ledger, so a replayed report cannot settle twice.
- **Admin-only storage.** `ProcessingAttempt` is admin-only at the database level; customers cannot read
  attempts even for their own project.
- **Bounded storage.** Models capped at 12, strings truncated, no media, no blobs, no transcripts.
- **Secrets stay server-side.** No secret is returned in a response, written to a log or printed in a
  document; the docs name the secrets but never contain values.

## 6. Tests and exact results

```
node --test tests/*.test.js
tests 209   pass 209   fail 0
```

New this phase: `engine-telemetry` 14, `engine-attempts` 15, `engine-cost` 12, `engine-lifecycle` 8 —
49 tests. The previous 160 still pass.

Scenarios covered: valid telemetry, missing fields, duplicate reports, out-of-order reports, replayed
reports, invalid job identifiers, unsupported contract versions, failed processing, cancelled
processing, partial processing, engine restart, retry after failure, hold-once, settle-once,
release-on-failure, release-on-cancel, refund-once, free operations never charged, and phase mapping
without invented percentages.

Entity round trip: a synthetic `ProcessingAttempt` was created with telemetry, values, models,
completeness, cost and billing, read back, and deleted. No record remains.

Endpoint check: `POST /api/public-routes/engine` with `{"action":"contract"}` returned
`503 {"error":"engine_token_not_configured"}` — the route is live and correctly refuses until the
secret exists.

Build: `npm run build` completed with exit 0.

## 7. Compatibility issues

- None with worker API v5: it was read, never edited, and the engine route duplicates none of it.
- `cost-model.js` gained three optional rates and a multiplier, all neutral by default; existing
  commercial tests pass unchanged, so current figures are identical.
- `ProgressStages` no longer exports the old stage list, only `stageIndex`, which it keeps.
- The engine must send `engine_id` when `ENGINE_ID` is configured, otherwise requests are refused
  `403`. This is intentional pinning, and it is documented.

## 8. Implemented versus simulated

**Implemented and tested:** contract normalisation and kinds, completeness, fingerprinting, replay and
ordering rules, restart detection, cost arithmetic and breakdown, snapshot storage, phase mapping,
entity schema, route authentication guard, build.

**Implemented, not exercised against a real engine:** the `attempt` write path end to end, settlement
triggered by a real completed job, the operator screen with real attempts, the `status` and `ack`
actions.

**Simulated:** the whole billing lifecycle in tests, against a ledger built from the same pure rules.

**Pending:** the engine's Rust client, `ENGINE_TOKEN` being set, one real job with telemetry, agreed
stage vocabulary, scheduled reconciliation, usage pricing.

## 9. Remaining integration work

1. Set `ENGINE_TOKEN` (and `ENGINE_ID` if the engine is a distinct identity) and put the same values in
   `C:\SamaraStudio-v1`.
2. Implement the `attempt` call in the Rust client per `docs/engine-telemetry-contract.md`.
3. Agree the stage vocabulary (`transcribing`, `planning`, `rendering`, `verifying`) so customer phases
   read correctly.
4. Run one real job with the worker unpaused by the owner, then a second customer for isolation.
5. Collect attempts, compare measured figures against the flat price, and only then decide on usage
   pricing.
6. Add scheduled reconciliation if settlement on view load proves too late.

## 10. Needs an owner decision

- The `ENGINE_TOKEN` value and whether to pin with `ENGINE_ID`.
- When the production worker may be unpaused for the first real telemetry run.
- Whether pricing stays flat or moves to usage, and the rates if it moves.
- Package prices, credit allowances, refund policy and whether credits expire (unchanged from phase 2).
