# Onboarding a local engine (isolated, synthetic first)

For the owner connecting a machine that is **not** the production worker. Follow it in order; every
step is reversible and none of them touches a production job.

The engine never claims, starts, completes or cancels a job. Worker API v5 owns the lifecycle. The
engine reports what it did about a job it was already given.

## 0. Prerequisites

| Thing | Where it comes from |
|---|---|
| `ENGINE_TOKEN` | Generated on **Credentials** (`/engine-credentials`), stored once in Windows Credential Manager. See `ENGINE-CREDENTIAL-SETUP.md` §3 |
| `ENGINE_ID` (optional) | The machine id to pin, e.g. `samara-win-01`. When set, every request must send the same `engine_id` |
| Base URL | `https://samara-edit-flow.base44.app` |
| Contract | `samara.engine.telemetry/1` |

The token is sent in the `x-engine-token` header (or `Authorization: Bearer …`). It never goes in a
URL, a log line or a config file.

## 1. Handshake: fetch the contract

```bash
curl -sS -X POST https://samara-edit-flow.base44.app/api/public-routes/engine \
  -H "content-type: application/json" \
  -H "x-engine-token: $ENGINE_TOKEN" \
  -d '{"action":"contract"}'
```

Expect `{ "contract": { "contract": "samara.engine.telemetry/1", "version": 1, "supported_versions": [1], ... } }`.
The descriptor lists every field, its accepted spellings, the outcomes and the error categories. Build
the client's serializer from it, not from memory: the document is generated from the same table the
endpoint validates against.

Refuse to run if `version` is not in `supported_versions`.

## 2. Identify the machine

Every report carries `engine_id` and `engine_version`. `engine_version` must be the real build of the
engine that produced the work, not a constant.

- With `ENGINE_ID` set, a request whose `engine_id` differs is refused `403 engine_not_authorised`.
- A report about a job that another machine claimed is refused `403 job_not_yours`.

## 3. Receive a job

The engine learns of a job from its own worker process, which obtained it through worker API v5. It
must never poll Base44 for work, and it must never invent a job id.

Before starting, the engine may confirm the job is still wanted:

```bash
-d '{"action":"ack","job_id":"<job id>"}'
# { "status": "rendering", "stop": false, "reason": "job_active" }
```

`stop: true` means the job is cancelled, failed or completed: abandon the work and release resources.
Poll this between stages, not in a tight loop.

## 4. Report an attempt

One report per attempt, sent when the attempt reaches an outcome.

```bash
curl -sS -X POST https://samara-edit-flow.base44.app/api/public-routes/engine \
  -H "content-type: application/json" \
  -H "x-engine-token: $ENGINE_TOKEN" \
  -d '{
    "action": "attempt",
    "report": {
      "contract": "samara.engine.telemetry/1",
      "job_id": "JOB_ID",
      "project_id": "PROJECT_ID",
      "attempt_id": "local-0001",
      "attempt_number": 1,
      "engine_id": "synthetic-win-01",
      "engine_version": "rust-synthetic-0.1.0",
      "started_at": "2026-12-29T12:00:00Z",
      "completed_at": "2026-12-29T12:03:10Z",
      "outcome": "completed",
      "source_duration_seconds": 61,
      "source_width": 1080,
      "source_height": 1920,
      "source_fps": 30,
      "audio_duration_seconds": 61,
      "speakers_detected": 1,
      "analysis_seconds": 12,
      "transcription_seconds": 20,
      "vision_seconds": 4,
      "editorial_seconds": 3,
      "render_seconds": 33,
      "gpu_seconds": 58,
      "cpu_seconds": 91,
      "model_calls": 3,
      "peak_vram_mb": 6144,
      "peak_ram_mb": 4096,
      "output_duration_seconds": 42,
      "output_width": 1080,
      "output_height": 1920,
      "output_fps": 30,
      "output_container": "mp4",
      "output_codec": "h264",
      "render_completed": true,
      "upload_completed": true,
      "output_object_key": "outputs/<job_id>.mp4",
      "output_size_bytes": 48000000,
      "output_sha256": "<64 hex characters>",
      "output_readable": true,
      "probe_ok": true,
      "probe_container": "mp4",
      "probe_video_streams": 1,
      "probe_audio_streams": 1,
      "probe_duration_seconds": 42,
      "probe_width": 1080,
      "probe_height": 1920,
      "probe_fps": 30,
      "probe_size_bytes": 48000000,
      "audio_required": true,
      "models": [{"name":"whisper","version":"large-v3","quantization":"int8","role":"transcription"}]
    }
  }'
```

### Output evidence is what a charge rests on

`outcome: "completed"` and a duration are not enough. A completed report must also carry
`render_completed`, `upload_completed`, `output_object_key`, `output_size_bytes` and a 64-character
hex `output_sha256`, and Base44 then checks the object against the bucket itself.

The four stages are `render_completed` → `upload_completed` → `output_verified` →
`customer_delivered`. Only `output_verified` may settle a credit, and a customer downloading the file
is a later stage that proves nothing about whether you uploaded it.

If the object is missing, a different size, a different digest, or unreadable, the report is still
recorded — with the reason — and the customer's hold is released instead of charged. Do not send
evidence you did not produce: a report naming an object that is not in the bucket costs the job its
charge.

Run FFprobe on the file you wrote, after writing it, and send what it says: `probe_ok`,
`probe_container`, `probe_video_streams`, `probe_audio_streams`, `probe_duration_seconds`,
`probe_width`, `probe_height`, `probe_fps`, `probe_size_bytes`. Base44 cannot decode the file, so this
is the only evidence that the output is a playable video rather than a file of the right size, and a
completed report without a probe is `unverified` and is not billed. Set `audio_required: false` for a
deliberately silent deliverable. A probe that contradicts your own reported duration, resolution,
frame rate, container or size fails the same check as a missing one.

### Honesty rules for values

A number is only sent if it was measured. Otherwise send the kind explicitly:

```json
"gpu_seconds": { "kind": "estimated", "value": 58 }
"vision_seconds": { "kind": "not_applicable" }
"peak_vram_mb": { "kind": "unavailable" }
```

- `measured` (default when a bare number is sent): the engine observed it.
- `estimated`: derived, not observed. Never promoted to measured by Base44.
- `not_applicable`: the stage does not exist for this job.
- `unavailable`: it exists but was not captured.

An omitted field is treated as `unavailable`, never as zero. Sending `0` means zero.

### Failures

```json
"outcome": "failed", "error_category": "render", "error_message": "FFmpeg exited with code 1"
```

`error_category` must be one of the categories in the descriptor. Use `partial` when the engine
produced something but did not finish. A partial outcome is never billed as a finished video: the hold
is released, whatever the worker later records for the job.

## 5. Read the response

| Response | Meaning | What the engine should do |
|---|---|---|
| `200 {accepted: true}` | Stored. `attempt.billing` shows whether a credit movement happened | Keep the `attempt_id`; do not resend |
| `200 {accepted: false, duplicate: true}` | This exact report already arrived | Stop. It was counted once |
| `200 {accepted: false, stale: true}` | An older report for the same attempt | Stop. The newer one stands |
| `409 attempt_outcome_locked` | The attempt already has a terminal outcome | Use a **new** `attempt_id` for new work |
| `409 attempt_number_in_use` | Another attempt on this job already owns that number | Send the number in `expected_attempt_number` |
| `409 attempt_number_out_of_sequence` | The number skips ahead of the job's chain | Send the number in `expected_attempt_number` |
| `409 out_of_order_report` | The number is behind the chain and unused | Send the next number, not an old one |
| `409 attempt_number_locked` | The attempt exists under a different number | Keep the number the attempt was created with |
| `422 invalid_report` with `attempt_number_required` | No `attempt_number` was sent | Send the integer for this attempt |
| `422 invalid_report` | Shape or contract version refused; `errors[]` names the fields | Fix the payload. Nothing was stored |
| `422 project_mismatch` | The `project_id` is not the job's project | Send the job's project, or omit it |
| `403 engine_not_authorised` | `engine_id` does not match the pinned machine | Fix the machine id |
| `403 job_not_yours` | Another machine holds this job | Do not report it |
| `404 unknown_job` | No such job | Drop it |
| `401 unauthorized` | Wrong or missing token | Stop and check the credential |
| `503 engine_token_not_configured` | The app has no `ENGINE_TOKEN` | Tell the operator |

## 6. Retries and restarts

- A retry is a **new** `attempt_id` with `attempt_number` incremented and `previous_attempt_id` set.
- `attempt_number` is mandatory and is validated against the job's chain: the first attempt of a job
  is `1`, every later attempt is exactly one more than the highest number Base44 already holds. A
  missing number, a number another attempt owns, or a number that skips ahead is refused with the
  expected value in `expected_attempt_number`. An attempt keeps the number it was created with.
- A crash mid-attempt, followed by a restart on the same work, keeps the same `attempt_id`: Base44
  records `restart_detected` and never bills twice. A restart does **not** reset the numbering: new
  work after a restart continues the chain, and reusing an old number under a new id is refused.
- Never resend a finished report with a new `completed_at` to "correct" it: that is a stale or locked
  report, not a correction. Send a new attempt instead.

## 7. Check what the operator will see

```bash
-d '{"action":"status","job_id":"<job id>"}'
```

Returns each attempt, its outcome, its completeness label, the duplicate count and the retry chain.

## Do not

- Poll for work. Claiming belongs to worker API v5.
- Send a report for a job the machine did not run.
- Write telemetry that describes a stage as finished when it was skipped: send `not_applicable`.
- Put the token in a URL, a log, a commit or a diagnostic dump.
- Retry a `409` or a `422` unchanged; both will keep failing.

## First isolated client checklist

1. `action: contract` returns version 1.
2. A wrong token returns `401`, and the right one does not.
3. One synthetic job, created for a synthetic customer, reports `accepted: true`.
4. The same report sent twice returns `duplicate: true` the second time.
5. A second attempt with a new id and `previous_attempt_id` is accepted and numbered correctly.
6. The operator page shows the attempts with a completeness label and a billing state.
7. The synthetic customer's ledger shows exactly one charge, or none if the job failed.

Only after all seven are recorded is the integration considered proven.
