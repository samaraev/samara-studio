# Engine telemetry contract

Version **1** · contract id `samara.engine.telemetry/1`
Implementation: `src/lib/engine/telemetry-contract.js` (the single source of truth; this document is
derived from it and must not diverge).

The local engine reports what it actually did. Base44 records that report, prices it, and never
promotes a value the engine did not send.

## 1. Transport and authentication

| Item | Value |
|---|---|
| URL | `https://samara-edit-flow.base44.app/api/public-routes/engine` |
| Method | `POST`, `application/json` |
| Credential | `x-engine-token: <ENGINE_TOKEN>` (or `Authorization: Bearer <ENGINE_TOKEN>`) |
| Optional pin | `ENGINE_ID` secret; when set, every request's `engine_id` must equal it |
| Rejected without credential | `401 {"error":"unauthorized"}` |
| Credential not configured yet | `503 {"error":"engine_token_not_configured"}` |
| Wrong engine id | `403 {"error":"engine_not_authorised"}` |

The token is compared in constant time. It is server-side only: it never appears in a browser
response, a log line or a page. A token is a machine credential, not a user credential: it grants no
customer data, only the four actions below.

## 2. Actions

| Action | Purpose |
|---|---|
| `contract` | Returns the contract descriptor: version, field list, accepted paths, enums |
| `attempt` | Submits one processing attempt's telemetry |
| `status` | Lists the attempts recorded for one job and their retry chain |
| `ack` | Cancellation acknowledgement: is this job closed, should the engine stop |

`attempt`, `status` and `ack` require `engine_id` when `ENGINE_ID` is configured.

Nothing in this contract can claim, start, advance, fail, cancel or clean up a job. Those remain the
worker API v5 lifecycle and are unchanged.

## 3. Kinds: the four value states

Every field carries a kind. The engine chooses the kind; Base44 never upgrades it.

| Kind | Meaning |
|---|---|
| `measured` | The engine measured it. Only kind that can enter a cost calculation |
| `estimated` | The engine inferred or sampled it. Kept and shown, never priced |
| `unavailable` | The engine could not determine it. Stored as `null` |
| `not_applicable` | It does not apply to this attempt (for example output duration after a failure) |

A field the engine omits becomes `unavailable`. It never becomes `0`. Sending `0` is a claim that the
value is zero; omitting it is a claim that it is unknown. The two are never conflated.

A value may be declared explicitly:

```json
{ "gpu_seconds": { "value": 210.4, "kind": "estimated" } }
```

## 4. Fields

`required` means identity: a report without it is refused with `422`.

### Identity

| Key | Type | Required | Accepted paths |
|---|---|---|---|
| `job_id` | text | yes | `job_id`, `jobId` |
| `project_id` | text | no | `project_id`, `projectId` |
| `attempt_id` | text | yes | `attempt_id`, `attemptId` |
| `engine_version` | text | yes | `engine_version`, `engineVersion`, `engine.version` |
| `engine_id` | text | no | `engine_id`, `engineId`, `engine.id` |

### Timing

| Key | Type | Accepted paths |
|---|---|---|
| `started_at` | ISO timestamp | `started_at`, `startedAt`, `timing.started_at` |
| `completed_at` | ISO timestamp | `completed_at`, `completedAt`, `timing.completed_at` |

### Source

| Key | Type | Accepted paths |
|---|---|---|
| `source_duration_seconds` | number | `source_duration_seconds`, `source.duration_seconds`, `source.durationSeconds` |
| `source_width` | number | `source_width`, `source.width` |
| `source_height` | number | `source_height`, `source.height` |
| `source_fps` | number | `source_fps`, `source.fps` |
| `audio_duration_seconds` | number | `audio_duration_seconds`, `source.audio_duration_seconds`, `audio.duration_seconds` |

### Content

| Key | Type | Accepted paths |
|---|---|---|
| `speakers_detected` | number | `speakers_detected`, `content.speakers_detected` |

### Workload

| Key | Type | Accepted paths |
|---|---|---|
| `analysis_seconds` | number | `analysis_seconds`, `timing.analysis_seconds` |
| `transcription_seconds` | number | `transcription_seconds`, `timing.transcription_seconds` |
| `vision_seconds` | number | `vision_seconds`, `timing.vision_seconds` |
| `editorial_seconds` | number | `editorial_seconds`, `timing.editorial_seconds` |
| `render_seconds` | number | `render_seconds`, `timing.render_seconds` |
| `gpu_seconds` | number | `gpu_seconds`, `resources.gpu_seconds` |
| `cpu_seconds` | number | `cpu_seconds`, `resources.cpu_seconds` |
| `model_calls` | number | `model_calls`, `models.calls`, `resources.model_calls` |

### Resources

| Key | Type | Accepted paths |
|---|---|---|
| `peak_vram_mb` | number | `peak_vram_mb`, `resources.peak_vram_mb` |
| `peak_ram_mb` | number | `peak_ram_mb`, `resources.peak_ram_mb` |

### Models

| Key | Type | Accepted paths |
|---|---|---|
| `models` | list of `{name, version, quantization, role}` | `models`, `models.used` |

At most 12 entries are kept. Each string is trimmed to 120 characters.

### Output

| Key | Type | Accepted paths |
|---|---|---|
| `output_duration_seconds` | number | `output_duration_seconds`, `output.duration_seconds` |
| `output_width` | number | `output_width`, `output.width` |
| `output_height` | number | `output_height`, `output.height` |
| `output_fps` | number | `output_fps`, `output.fps` |
| `output_container` | text | `output_container`, `output.container` |
| `output_codec` | text | `output_codec`, `output.codec`, `output.video_codec` |

### Delivery evidence

A duration is a claim about a render. These fields are what proves a file exists, and they are what
settlement rests on (see §6).

| Key | Type | Accepted paths |
|---|---|---|
| `output_object_key` | text | `output_object_key`, `output.object_key`, `output.key`, `output.storage_key` |
| `output_size_bytes` | number | `output_size_bytes`, `output.size_bytes` |
| `output_sha256` | text (64 hex) | `output_sha256`, `output.sha256`, `output.checksum` |
| `render_completed` | boolean | `render_completed`, `delivery.render_completed`, `stages.render_completed` |
| `upload_completed` | boolean | `upload_completed`, `delivery.upload_completed`, `stages.upload_completed` |
| `output_readable` | boolean | `output_readable`, `output.readable`, `delivery.output_readable` |

`OUTPUT_EVIDENCE_FIELDS` = `render_completed`, `upload_completed`, `output_object_key`,
`output_size_bytes`, `output_sha256`, `probe_ok`, `probe_video_streams`, `probe_audio_streams`,
`probe_duration_seconds`, `probe_size_bytes`. A completed report without them is recorded as
`unverified`.

### Post-render probe

Storage answers "is there an object at that size". It cannot answer "is that object a playable video",
because a HEAD never decodes anything. Only the engine can inspect the file it wrote, so the contract
asks it to and the control plane checks the inspection for consistency with the rest of the report. It
never claims to have decoded the file itself.

| Key | Type | Accepted paths |
|---|---|---|
| `probe_ok` | boolean | `probe_ok`, `probe.ok`, `output.probe.ok` |
| `probe_container` | text | `probe_container`, `probe.container`, `output.probe.container` |
| `probe_video_streams` | number | `probe_video_streams`, `probe.video_streams`, `output.probe.video_streams` |
| `probe_audio_streams` | number | `probe_audio_streams`, `probe.audio_streams`, `output.probe.audio_streams` |
| `probe_duration_seconds` | number | `probe_duration_seconds`, `probe.duration_seconds`, `output.probe.duration_seconds` |
| `probe_width` | number | `probe_width`, `probe.width`, `output.probe.width` |
| `probe_height` | number | `probe_height`, `probe.height`, `output.probe.height` |
| `probe_fps` | number | `probe_fps`, `probe.fps`, `output.probe.fps` |
| `probe_size_bytes` | number | `probe_size_bytes`, `probe.size_bytes`, `output.probe.size_bytes` |
| `audio_required` | boolean | `audio_required`, `output.audio_required`, `probe.audio_required` |

`OUTPUT_PROBE_FIELDS` lists all ten. A probe is consistent when all of the following hold:

- `probe_ok = true` — the engine's FFprobe inspection itself succeeded;
- `probe_video_streams` ≥ 1;
- `probe_size_bytes` > 0 and equal to `output_size_bytes`;
- `probe_duration_seconds` > 0 and within 1 second or 2% of `output_duration_seconds`;
- `probe_container` matches `output_container`, when both are present;
- `probe_width` and `probe_height` match `output_width` and `output_height`, when both are present;
- `probe_fps` within 0.5 of `output_fps`, when both are present;
- `probe_audio_streams` ≥ 1 unless `audio_required = false`.

A missing probe is `probe_not_reported`; a failed one is `probe_failed`. Either closes the settlement
gate under the default policy. A silent deliverable is legitimate but must be declared with
`audio_required = false`.

### Outcome and error

| Key | Type | Accepted paths |
|---|---|---|
| `outcome` | `completed` \| `failed` \| `cancelled` \| `partial` | `outcome`, `result.outcome` |
| `error_category` | see list below | `error_category`, `error.category`, `result.error_category` |
| `error_message` | text (1000) | `error_message`, `error.message` |

Error categories: `source_download`, `source_invalid`, `transcription`, `vision`, `editorial`,
`render`, `upload`, `resource_exhausted`, `timeout`, `engine_internal`, `cancelled`, `unknown`.

### Retry

| Key | Type | Accepted paths |
|---|---|---|
| `attempt_number` | number (required, integer ≥ 1) | `attempt_number`, `retry.attempt_number` |
| `max_attempts` | number | `max_attempts`, `retry.max_attempts` |
| `previous_attempt_id` | text | `previous_attempt_id`, `retry.previous_attempt_id` |

## 5. Completeness

Base44 computes completeness from the report, never from a claim:

```
costComplete = every field in COST_REQUIRED_FIELDS is measured AND outcome === "completed"
COST_REQUIRED_FIELDS = source_duration_seconds, analysis_seconds, model_calls,
                       gpu_seconds, render_seconds, output_duration_seconds
label = absent    (nothing measured)
      | partial   (identity or cost fields missing)
      | complete  (identity and cost fields measured, outcome completed)
```

Completeness is stored on the attempt and shown to the operator. A partial report still settles a job
at its reservation; it never produces a measured cost.

## 6. Output evidence and settlement

Four stages, in this order. Each is computed, never taken from a claim:

| Stage | Reached when |
|---|---|
| `render_completed` | `outcome = completed`, `render_completed = true`, and a measured `output_duration_seconds` > 0 |
| `upload_completed` | the above, plus `upload_completed = true`, an object key, a size > 0 and a well-formed SHA-256 |
| `output_verified` | the above, plus storage confirms the object exists at that size and, when the bucket exposes a digest, at that digest, nothing is reported unreadable, and the post-render probe is present and consistent |
| `customer_delivered` | the above, plus the customer downloaded the file. Informational only |

`disposition` follows from the furthest stage: `complete` only at `output_verified`, otherwise
`unverified`. `failed`, `cancelled` and `partial` outcomes keep their own disposition.

Settlement requires `output_verified`. The billing policy decides the bar:

- `output_verification = "required"` (default): storage must independently confirm the object **and**
  the engine's post-render probe must be present and consistent. A missing object, a size mismatch, a
  digest mismatch, an unreadable file, a storage check that could not run, a missing probe, a failed
  probe, a missing video stream, a missing audio stream that was required, or a probe that disagrees
  with the report all close the gate, and the hold is released instead of charged.
- `output_verification = "job_status"`: the engine's own render and upload declaration is accepted
  without the probe. This is a deliberate operator choice, never the default.

A job that already settled is never changed by a later or replayed report. A customer download never
settles anything and never proves a file exists.

What storage can and cannot confirm: a HEAD gives existence and size exactly, and a digest only when
the bucket returns `x-amz-checksum-sha256`. An absent digest is recorded as uncompared, never as a
match. A HEAD never proves decodability, which is why `output_readable` is a declaration the engine
must make.

## 7. Replay, ordering and restarts

Every report has a fingerprint over its field values and kinds. `attempt_id` plus `job_id` identifies
the attempt.

| Situation | Result |
|---|---|
| Same attempt, same fingerprint | `200 {"accepted":false,"duplicate":true}` and the stored `duplicate_count` is incremented |
| Same attempt, older `completed_at` | `200 {"accepted":false,"stale":true}`, stored report untouched |
| Same attempt, stored outcome terminal and different | `409 {"reason":"attempt_outcome_locked"}` |
| Same attempt, richer report of the same outcome | accepted, supersedes the stored copy |
| New `attempt_id` | a new attempt, accepted |
| Same attempt, new `engine_version` | accepted and `restart_detected: true` |
| Unsupported contract version | `422 {"errors":[{"code":"unsupported_contract_version"}]}` |
| Unknown job | `404 {"error":"unknown_job"}` |
| `project_id` does not match the job | `422 {"error":"project_mismatch"}` |

A duplicate, stale or locked report never triggers a billing action.

## 8. Request example

```json
{
  "action": "attempt",
  "engine_id": "samara-win-01",
  "report": {
    "contract": "samara.engine.telemetry/1",
    "job_id": "6b32…",
    "project_id": "…",
    "attempt_id": "att-0001",
    "engine_version": "samara-engine 0.3.1",
    "started_at": "2026-12-29T10:00:00Z",
    "completed_at": "2026-12-29T10:04:30Z",
    "source": { "duration_seconds": 612, "width": 1920, "height": 1080, "fps": 30 },
    "audio_duration_seconds": 611,
    "speakers_detected": 1,
    "timing": { "analysis_seconds": 42, "transcription_seconds": 18, "render_seconds": 96 },
    "resources": { "gpu_seconds": 210, "cpu_seconds": 320, "peak_vram_mb": 8120, "model_calls": 14 },
    "models": [{ "name": "whisper", "version": "large-v3", "quantization": "int8", "role": "transcription" }],
    "output": { "duration_seconds": 58, "width": 1080, "height": 1920, "fps": 30 },
    "outcome": "completed",
    "attempt_number": 1,
    "max_attempts": 3
  }
}
```

## 9. Response

```json
{
  "accepted": true,
  "superseded": false,
  "attempt": {
    "attempt_id": "att-0001",
    "job_id": "6b32…",
    "outcome": "completed",
    "completeness": { "measured": 27, "fields": 30, "label": "complete", "costComplete": true },
    "cost": { "mode": "flat", "basis": "flat", "credits": 1, "held": 1, "wouldTake": 1, "breakdown": [] },
    "billing": { "state": "settled", "chargeable": true, "held": 0, "charged": 1, "refunded": 0 },
    "restart_detected": false
  },
  "job_status": "completed",
  "job_retry": { "attempts": 1, "error": "" },
  "contract": "samara.engine.telemetry/1"
}
```

`billing` is informational. Credits move only through reconciliation, which reads the job, not the
report.

## 10. Compatibility

Version 1 is the only supported version. A report declaring another version is refused rather than
guessed at. A future version adds a new `SUPPORTED_CONTRACT_VERSIONS` entry and keeps version 1
working; the engine may send `contract` on every report to be explicit.

## 11. What this contract deliberately excludes

No file, blob, transcript or timeline travels through it. Telemetry is numbers, short strings and
model metadata. Media moves only through the worker API's storage plane, and the timeline only through
`complete`.
