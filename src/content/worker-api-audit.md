# Samara Studio — Windows worker API audit and reference

**App:** https://samara-edit-flow.base44.app
**Worker endpoint:** `POST https://samara-edit-flow.base44.app/api/public-routes/worker`
**Machine:** Windows 11, RTX 5070 Ti Laptop 12 GB, 32 GB RAM, Rust worker at `C:\SamaraStudio`
**Local engines:** whisper.cpp (CPU), Basalt on `http://127.0.0.1:8080/v1`, FFmpeg
**Document version:** 5, 29 December 2026 (adds the full implementation specification, the diagnostic one-shot lifecycle and the terminal-state rules)

No secret values appear in this document. Only secret names.

**Contract source:** `src/routes/api/public-routes/worker.js`, `src/lib/worker/claim-queue.js` and
`src/lib/worker/job-lifecycle.js`. Every rule below was read from that code. The claim rules are
covered by `tests/worker-claim.test.js` and the terminal-state rules by
`tests/worker-lifecycle.test.js`.

---

## 1. Exact production endpoint

```
POST https://samara-edit-flow.base44.app/api/public-routes/worker
```

- One single URL for every operation. The operation is chosen by the `action` field in the JSON
  body, not by the path.
- Multipart uploads use the same URL with `content-type: multipart/form-data`.
- There is no GET handler. A GET returns the app shell (HTML), so a GET proves nothing about the
  endpoint; only a POST tells you the truth.
- The route lives under `/api/public-routes/` because that is the only prefix reachable for callers
  who do not have a Base44 login. The worker never logs into the app.
- The machine makes outbound HTTPS calls only. Nothing connects inbound to the PC, and no port is
  opened on it.

## 2. HTTP methods and authentication

| Item | Value |
|------|-------|
| Method | `POST` for every operation, including uploads |
| Auth header | `x-worker-token: <WORKER_TOKEN secret>` |
| Alternative header | `Authorization: Bearer <WORKER_TOKEN secret>` |
| Content type | `application/json`, or `multipart/form-data` for uploads |
| Machine identity | `worker_id` field in every JSON body, must equal the `WORKER_ID` secret |
| Rate limiting | None at the endpoint. The worker polls on a timer; a busy loop is not needed |

Authentication is checked as the first statement of the handler, before any database access. The
token is a backend secret: it is never sent to a browser, never appears in the app's client code,
and never appears in a signed URL.

Request flow for every call:

1. `WORKER_TOKEN` read from the app secrets. If unset → `503 worker_token_not_configured`.
2. Token compared with the header. Mismatch or missing → `401 unauthorized`.
3. If the body is multipart, it is treated as an upload (token only, no identity pin).
4. Otherwise the JSON body is parsed. Bad JSON → `400 invalid_json`.
5. `WORKER_ID` read from the app secrets. If unset → `503 worker_id_not_configured`.
6. `worker_id` compared with `WORKER_ID`. Mismatch → `403 worker_not_authorised`.
7. `action` dispatched. Unknown action → `400 unknown_action`.

## 3. Operations and exact request schemas

Every JSON request contains `action` and `worker_id`. `telemetry` is optional on every call and
merges into the machine record.

### 3.1 `heartbeat`
Also the registration call: the first heartbeat creates the machine record. Send every 10–30 s.

```json
{
  "action": "heartbeat",
  "worker_id": "samara-win-01",
  "status": "idle",
  "current_job_id": "",
  "jobs_completed": 0,
  "telemetry": {
    "worker_version": "1.1.0",
    "machine": "MSI Vector A16 HX",
    "name": "Windows worker",
    "model_id": "basalt",
    "model_endpoint": "http://127.0.0.1:8080/v1",
    "model_status": "ok",
    "transcription_status": "ok",
    "render_status": "ok",
    "gpu_name": "NVIDIA GeForce RTX 5070 Ti Laptop GPU",
    "gpu_memory_total_mb": 12282,
    "gpu_memory_used_mb": 512,
    "gpu_utilization_pct": 3,
    "ram_total_mb": 32768,
    "ram_used_mb": 12000,
    "cpu_load_pct": 21,
    "disk_free_gb": 412.5,
    "rust_engine_version": "0.9.0",
    "ffmpeg_version": "7.1",
    "edl_version": "1",
    "transcription_engine": "whisper.cpp ggml-base",
    "visual_engine": "rust-scene-detect",
    "last_restart_at": "2026-12-28T18:40:00Z",
    "last_error": "",
    "capabilities": ["transcribe", "analyse", "plan", "render"],
    "queue_depth": 0
  },
  "lines": [
    { "level": "info", "stage": "boot", "message": "worker started, engines probed" }
  ]
}
```

Field notes:
- `status`: `idle` | `busy` | `paused` | `offline`. A paused machine stays paused: the endpoint
  forces `paused` when the operator has paused claims, so the worker cannot override it.
- `model_status`, `transcription_status`, `render_status`: `ok` | `unreachable` | `unknown`.
- Numbers must be non-negative; anything else is ignored.
- `capabilities`: up to 20 strings.
- `lines`: up to 40 log records per call, stored in the worker log.

### 3.2 `poll`
Lists the queue without claiming. Also reaps expired leases.

```json
{ "action": "poll", "worker_id": "samara-win-01", "telemetry": { "model_status": "ok" } }
```

### 3.3 `claim`
Claims the next job. Only one heavy job at a time; a claim is refused until the previous job has
recorded cleanup.

```json
{ "action": "claim", "worker_id": "samara-win-01", "telemetry": { "model_status": "ok" } }
```

Order: `priority` descending, then `created_date` ascending (FIFO within a priority).

Optional `job_kind` restricts the claim to one kind of job:

```json
{ "action": "claim", "worker_id": "samara-win-01", "job_kind": "diagnostic" }
```

- Allowed values: `ai_edit`, `final_render`, `diagnostic`. Anything else → `400 invalid_job_kind`.
- When supplied, only jobs whose `kind` matches exactly are claimable. The restriction is applied
  in the database query itself (`status: queued`, `engine: production`, `kind: <job_kind>`), before
  any job is leased or assigned to the worker, and again when the candidate is picked.
- A `diagnostic` claim therefore never takes an `ai_edit` or `final_render` job, even one with a
  higher `priority`. If no diagnostic is queued it answers `{"job":null,"reason":"queue_empty"}`,
  exactly as an empty queue does.
- Omitted, `null` or blank means any kind, so the production worker's behaviour is unchanged.
  Priority ordering, FIFO inside a priority, the 15-minute lease, the one-heavy-job rule, the
  paused state and the worker identity check are untouched.
- A diagnostic run is the intended use: it lets the machine prove transcription without touching a
  customer project while a render is queued.

### 3.4 `progress`
Reports stage and progress. **Every progress call renews the 15-minute lease**, so there is no
separate renew operation.

```json
{
  "action": "progress",
  "worker_id": "samara-win-01",
  "jobId": "6a1f...",
  "status": "rendering",
  "progress": 64,
  "stage": "render",
  "message": "FFmpeg libx264 1080x1920 frame 1150/1800",
  "lines": [
    { "level": "info", "stage": "render", "message": "frame 1150/1800" }
  ]
}
```

- `status` must be one of the active statuses or it is ignored.
- `progress` is clamped to 0–100. Omitting the field counts as 0, so always send it.
- If the job was cancelled, the response carries `"cancelled": true`. The worker must stop
  immediately, delete its files and call `cleanup`.
- If the job already failed or completed, the response carries `"closed": true` and nothing is
  written. Stop and clean up; the job will not run again.
- A `progress` call on a finished job writes nothing, so it doubles as the only way to read a
  job's current status: there is no separate status action.

### 3.5 `complete`
Delivers the result. For `ai_edit` an EDL is mandatory; for `final_render` a file is expected; for
`diagnostic` a transcript is mandatory.

```json
{
  "action": "complete",
  "worker_id": "samara-win-01",
  "jobId": "6a1f...",
  "result_uri": "private://.../render.mp4",
  "output_asset_id": "private://.../render.mp4",
  "source_asset_ids": ["asset-a", "asset-b"],
  "edl": { "fps": 30, "tracks": [], "clips": [], "media": [] },
  "provenance": {
    "worker_version": "1.1.0",
    "model_id": "basalt",
    "transcription_engine": "whisper.cpp ggml-base",
    "visual_engine": "rust-scene-detect",
    "rust_engine_version": "0.9.0",
    "edl_version": "1",
    "render_engine": "ffmpeg 7.1 libx264"
  }
}
```

Diagnostic completion:

```json
{
  "action": "complete",
  "worker_id": "samara-win-01",
  "jobId": "6a1f...",
  "transcript": "Привет, это проверка связи.",
  "transcript_uri": "private://.../transcript.json",
  "source_asset_ids": ["diag-1700000000"],
  "provenance": { "transcription_engine": "whisper.cpp ggml-base" }
}
```

Rules enforced by the server:
- A repeat is safe only once the job is `completed`: it returns `alreadyCompleted: true` and
  changes nothing.
- Between `complete` and `cleanup` the job is `cleaning` or `uploading`, so a repeated `complete`
  there would attach a second render asset and a second project version. Send `complete` once,
  then `cleanup`. A diagnostic repeat is harmless because it writes no project records, but it is
  still not a substitute for reading the job state.
- A `failed` or `cancelled` job is refused with `409 job_closed` and is not modified.
- Media ids the worker reports are re-resolved against the project's own `MediaAsset` records.
  Storage URIs, durations, dimensions and fps always come from the database, so a timeline can
  never point at a foreign file. Unknown ids are dropped.
- A diagnostic never touches a project.

### 3.6 `cleanup`
Confirms the machine's temporary files are gone and releases the machine.

```json
{ "action": "cleanup", "worker_id": "samara-win-01", "jobId": "6a1f..." }
```

Cleanup always frees the machine, but it only finishes a job that is still running. The outcome
depends on the job's status:

| Status on entry | What cleanup does |
|---|---|
| `queued`, `downloading`, `analysing`, `rendering`, `uploading`, `cleaning` | `completed`, `progress: 100`, `completed_at` kept, `cleaned_at` set, project `ready`, `jobs_completed` +1 |
| `failed` | `cleaned_at` and a message only. Stays `failed`, project untouched, counter unchanged |
| `cancelled` | `cleaned_at` and a message only. Stays `cancelled`, counter unchanged |
| `completed` | Nothing written. Response carries `alreadyCompleted: true`, counter unchanged |

**Cleanup is idempotent.** Repeating it releases the machine again but increments `jobs_completed`
only on the call that actually completed the job. A failed job never becomes `completed` through
cleanup, so `fail {retry:false}` followed by `cleanup` is a safe terminal sequence.

### 3.7 `fail`
Reports a failure.

```json
{
  "action": "fail",
  "worker_id": "samara-win-01",
  "jobId": "6a1f...",
  "error": "local_model_error: POST /v1/chat/completions returned 500",
  "retry": false,
  "message": "The local model refused the planning request.",
  "lines": [
    { "level": "error", "stage": "plan", "message": "model returned 500" }
  ]
}
```

- `retry` omitted or `true`: the job is requeued while `attempts < 3`.
- `retry: false`: the job fails immediately. Use it for configuration problems (missing model,
  missing engine) that a retry cannot fix.
- On final failure the project is marked `failed` so the customer sees it. A diagnostic has the
  pseudo-project `diagnostic`, and that update is guarded, so nothing is marked.
- A job that already finished is never touched: `completed` answers `alreadyCompleted: true`, and
  `failed` or `cancelled` answers `closed: true`. Neither is requeued.
- `attempts` was already incremented when the job was claimed, so the third claim is the last one.

### 3.8 `log`
Pushes log lines without a state change.

```json
{
  "action": "log",
  "worker_id": "samara-win-01",
  "lines": [ { "level": "warn", "stage": "audio", "message": "clip has no audio stream" } ]
}
```

### 3.9 `upload` (multipart, legacy small files)
```text
POST /api/public-routes/worker
x-worker-token: <WORKER_TOKEN>
content-type: multipart/form-data; boundary=...

fields: action=upload, jobId=<id>, worker_id=<id>, file=<binary>
```
The file is stored privately. Maximum 90 MB per request. Kept for transcripts and small
artifacts; renders use `output_session` below, which has no such ceiling.

### 3.10 `media_url` — refresh signed download URLs
```json
{ "action": "media_url", "worker_id": "samara-win-01", "jobId": "6a1f...", "mediaIds": ["asset-a"] }
```
Returns the same `media` array as `claim` (fresh one-hour URLs). Omit `mediaIds` for every asset of
the job's project. The job must be claimed by this worker, otherwise `403 job_not_yours`.

### 3.11 `output_session` — start a direct render upload
```json
{
  "action": "output_session",
  "worker_id": "samara-win-01",
  "jobId": "6a1f...",
  "size": 4200000000,
  "filename": "render.mp4",
  "content_type": "video/mp4"
}
```
Response when object storage is configured:
```json
{
  "mode": "multipart",
  "sessionId": "rec...",
  "key": "renders/<projectId>/<jobId>-1a2b3c4d.mp4",
  "uploadId": "...",
  "partSize": 67108864,
  "partsTotal": 63,
  "parts": [ { "partNumber": 1, "url": "https://…signed PUT…" } ],
  "expiresIn": 3600
}
```
Only the first 25 part URLs are returned; ask for the rest with `output_part`.
Response when storage is not configured:
```json
{ "mode": "legacy", "reason": "storage_not_configured", "message": "Large renders need object storage. Missing secrets: S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY." }
```
The worker then falls back to `upload` and logs a warning. `413 output_too_large` when the render
exceeds the configured maximum render size. `409 job_closed` for a finished or cancelled job.

### 3.12 `output_part` — fresh URL for one part
```json
{ "action": "output_part", "worker_id": "samara-win-01", "jobId": "6a1f...", "key": "renders/…", "uploadId": "…", "partNumber": 26 }
```
Returns `{ "partNumber": 26, "url": "…" }`. The key must start with `renders/<projectId>/` of the
job's own project, otherwise `422 invalid_output_key`.

### 3.13 Completing with a direct upload
```json
{
  "action": "complete",
  "worker_id": "samara-win-01",
  "jobId": "6a1f...",
  "output": {
    "key": "renders/<projectId>/<jobId>-1a2b3c4d.mp4",
    "uploadId": "…",
    "parts": [ { "partNumber": 1, "etag": "\"abc\"" } ],
    "size": 4200000000,
    "name": "render.mp4",
    "content_type": "video/mp4"
  },
  "result_size_bytes": 4200000000,
  "edl": { "…": "as before" }
}
```
The server completes the multipart upload, HEADs the object, refuses the completion if the object
is missing, records `result_uri = s3://<key>`, stores the render as a project media asset and only
then lets the job finish.

## 4. Response schemas and status codes

### 4.1 Status codes

| Code | Body | When |
|------|------|------|
| 200 | operation-specific | Success |
| 400 | `{"error":"invalid_json"}` | Body is not JSON |
| 400 | `{"error":"unknown_action"}` | `action` not recognised |
| 400 | `{"error":"jobId_required"}` | `jobId` missing on progress/complete/cleanup/fail |
| 400 | `{"error":"invalid_job_kind","message":"job_kind must be one of: ai_edit, final_render, diagnostic."}` | `claim` with an unknown `job_kind` |
| 400 | `{"error":"invalid_form"}` / `{"error":"file_required"}` | Bad multipart upload |
| 401 | `{"error":"unauthorized"}` | Token missing or wrong |
| 403 | `{"error":"worker_not_authorised","message":"..."}` | `worker_id` ≠ `WORKER_ID` |
| 403 | `{"error":"job_not_yours"}` | Storage action for a job claimed by another worker |
| 409 | `{"error":"job_closed"}` | `output_session` for a completed or cancelled job |
| 409 | `{"error":"job_closed","message":"This job is failed and accepts no result."}` | `complete` for a failed or cancelled job |
| 413 | `{"error":"file_too_large","message":"The render is N MB. ..."}` | Legacy upload over 90 MB |
| 413 | `{"error":"output_too_large"}` | Render above the configured maximum render size |
| 422 | `{"error":"invalid_output_key"}` | Output key outside `renders/<projectId>/` |
| 422 | `{"error":"output_missing"}` | `complete` referenced an object that is not in the bucket |
| 503 | `{"error":"storage_not_configured"}` | Storage action with no bucket secrets |
| 422 | `{"error":"edl_required"}` | `ai_edit` completed without an EDL |
| 422 | `{"error":"invalid_edl"}` | EDL has no usable clips |
| 422 | `{"error":"empty_timeline"}` | EDL converted to an empty timeline |
| 422 | `{"error":"transcript_required"}` | Diagnostic completed without a transcript |
| 503 | `{"error":"worker_token_not_configured","message":"..."}` | `WORKER_TOKEN` unset |
| 503 | `{"error":"worker_id_not_configured","message":"..."}` | `WORKER_ID` unset |

### 4.2 `heartbeat` response
```json
{
  "worker": {
    "id": "rec...", "worker_id": "samara-win-01", "engine": "production",
    "status": "idle", "paused": false,
    "last_seen_at": "2026-12-28T19:04:11.220Z",
    "jobs_completed": 12,
    "model_status": "ok", "transcription_status": "ok", "render_status": "ok",
    "config": { "model_endpoint": "http://127.0.0.1:8080/v1", "model_id": "basalt" }
  },
  "paused": false,
  "config": { "model_endpoint": "http://127.0.0.1:8080/v1", "model_id": "basalt" },
  "queue_depth": 2
}
```
`config` carries the settings saved on the Processing page. The worker applies them over
`config.json` at startup and on every poll, so the dashboard is not cosmetic.

### 4.3 `poll` response
```json
{
  "reaped": [ { "id": "6a1e...", "action": "requeued" } ],
  "paused": false,
  "queue_depth": 2,
  "config": { "model_id": "basalt" },
  "jobs": [
    { "id": "6a1f...", "kind": "ai_edit", "project_id": "proj...",
      "created_date": "2026-12-28T18:59:00.000Z", "priority": 0,
      "brief": "60 second cut for Instagram" }
  ]
}
```
`reaped[].action` is `requeued` or `failed`.

### 4.4 `claim` response, claimed
```json
{
  "job": {
    "id": "6a1f...", "kind": "ai_edit", "project_id": "proj...",
    "status": "downloading", "stage": "downloading", "progress": 5,
    "attempts": 1, "claimed_at": "2026-12-28T19:05:00.000Z",
    "engine": "production", "provider": "local_windows",
    "worker_id": "samara-win-01",
    "brief": "60 second cut for Instagram",
    "payload": {
      "project": { "id": "proj...", "name": "Launch teaser", "aspect_ratio": "9:16",
        "width": 1080, "height": 1920, "fps": 30, "language": "ru",
        "brief": "60 second cut for Instagram" },
      "media": [
        { "id": "asset-a", "name": "A001.mp4", "kind": "video",
          "mime_type": "video/mp4", "duration_seconds": 42.5,
          "width": 1920, "height": 1080, "fps": 30,
          "file_uri": "private://...", "url": "https://...signed...",
          "silences": [], "scene_cuts": [] }
      ],
      "output": { "width": 1080, "height": 1920, "fps": 30 }
    }
  },
  "config": { "model_id": "basalt" }
}
```

### 4.5 `claim` response, nothing to do
```json
{ "job": null, "reason": "queue_empty" }
```
`reason` values: `queue_empty`, `worker_busy`, `paused`, `project_missing`, `no_media`.
A `claim` carrying `job_kind` also answers `queue_empty` when no job of that kind is waiting.
A refused claim never burns an attempt, except `project_missing` / `no_media`, which fail the job.

### 4.6 `progress` response
```json
{ "job": { "id": "6a1f...", "status": "rendering", "progress": 64, "stage": "render" } }
```
Cancelled:
```json
{ "job": { "id": "6a1f...", "status": "cancelled" }, "cancelled": true }
```

### 4.7 `complete` response
```json
{ "job": { "id": "6a1f...", "status": "uploading", "progress": 90 },
  "versionId": "ver...", "durationFrames": 1800 }
```
Already delivered:
```json
{ "job": { "id": "6a1f...", "status": "completed" }, "alreadyCompleted": true }
```
Diagnostic: `{ "job": { ... "status": "cleaning", "result_transcript": "..." } }`

### 4.8 `cleanup` response
A running job, now finished:
```json
{ "job": { "id": "6a1f...", "status": "completed", "progress": 100,
    "completed_at": "2026-12-28T19:21:00.000Z", "cleaned_at": "2026-12-28T19:21:04.000Z" },
  "worker": { "worker_id": "samara-win-01", "status": "idle", "jobs_completed": 13 } }
```
A failed job, cleaned up but still failed:
```json
{ "job": { "id": "6a1f...", "status": "failed", "error": "local_transcription_error: ...",
    "cleaned_at": "2026-12-28T19:21:04.000Z" },
  "worker": { "worker_id": "samara-win-01", "status": "idle", "jobs_completed": 12 } }
```
A repeat after the job was already finished:
```json
{ "job": { "id": "6a1f...", "status": "completed" },
  "worker": { "worker_id": "samara-win-01", "status": "idle", "jobs_completed": 13 },
  "alreadyCompleted": true }
```

### 4.9 `fail` response
```json
{ "job": { "id": "6a1f...", "status": "queued", "attempts": 1,
    "error": "local_model_error: ..." },
  "retryScheduled": true,
  "worker": { "worker_id": "samara-win-01", "status": "idle" } }
```

### 4.10 `log` response
```json
{ "stored": 1 }
```

### 4.11 `upload` response
```json
{ "file_uri": "private://.../render.mp4", "name": "render.mp4",
  "size": 81234567, "content_type": "video/mp4" }
```

## 5. Worker registration and heartbeat examples

There is no separate registration step. The machine exists in the app the moment its first
heartbeat succeeds. That first call creates the record with `engine: production`, `status: idle`
and the identity from the secret.

First contact, PowerShell on the PC:

```powershell
$body = @{
  action    = "heartbeat"
  worker_id = "samara-win-01"
  status    = "idle"
  telemetry = @{ worker_version = "1.1.0"; model_status = "ok" }
} | ConvertTo-Json -Depth 5

Invoke-RestMethod -Method Post `
  -Uri "https://samara-edit-flow.base44.app/api/public-routes/worker" `
  -Headers @{ "x-worker-token" = $env:SAMARA_WORKER_TOKEN } `
  -ContentType "application/json" -Body $body
```

Steady state: the same call every 10–30 s, with `current_job_id` set while a job runs, and
`lines` carrying anything worth keeping.

What the operator then sees on the Processing page: online/offline (online means a heartbeat in
the last 90 s), last heartbeat, worker id and version, current job, GPU name and VRAM, RAM, CPU,
disk free, Whisper status, Basalt status and latency, FFmpeg status, engine versions, last
successful job and last error.

## 6. Job polling and claiming examples

Poll (look, do not take):
```json
{ "action": "poll", "worker_id": "samara-win-01", "telemetry": { "model_status": "ok" } }
```

Claim (take the next one):
```json
{ "action": "claim", "worker_id": "samara-win-01", "telemetry": { "model_status": "ok" } }
```

Loop shape used by the worker:

1. Poll every 5 s while idle. If `queue_depth > 0`, claim.
2. If `claim` returns `job: null`, honour `reason`: `paused` → back off a minute, `worker_busy` →
   finish the current job first, `queue_empty` → poll again.
3. On a claimed job: download the media, run the job, report progress, upload, complete, clean up.
4. Never claim a second job while one is unfinished. The endpoint refuses it anyway.

## 7. Progress, completion and failure examples

Progress during download, analysis, render and upload:
```json
{ "action": "progress", "worker_id": "samara-win-01", "jobId": "6a1f...",
  "status": "analysing", "progress": 35, "stage": "transcribe",
  "message": "whisper.cpp: 480 s audio" }
```
```json
{ "action": "progress", "worker_id": "samara-win-01", "jobId": "6a1f...",
  "status": "rendering", "progress": 70, "stage": "render",
  "message": "FFmpeg 1080x1920 libx264" }
```

Completion of an AI edit: `complete` with `edl` and `provenance`, then `cleanup`.

Completion of a render: upload the file (`file_uri`), then `complete` with
`result_uri = file_uri`, then `cleanup`.

Failure that should not retry:
```json
{ "action": "fail", "worker_id": "samara-win-01", "jobId": "6a1f...",
  "error": "local_model_unreachable: connection refused 127.0.0.1:8080",
  "retry": false }
```

Failure that may retry: omit `retry`, and the queue requeues up to three attempts.

Cancellation: the operator or the customer cancels in the app. The next `progress` returns
`cancelled: true`; the worker stops, deletes the work directory and calls `cleanup`.

## 8. Signed download and upload procedures

### Download (backend → worker)
1. `claim` returns `payload.media[].url`, a signed URL valid for one hour, minted server-side for
   that private file.
2. The worker downloads with a plain HTTPS GET. No credentials are attached and none are needed.
3. If the URL expires mid-download (a very large file), call `progress` and re-`claim` logic is not
   needed: the URL is re-issued on the next claim after the lease expires.

### Upload (worker → backend)
1. `POST` the same endpoint with `multipart/form-data`, fields `action=upload`, `jobId`,
   `worker_id`, and the file.
2. The response is `{ "file_uri": "private://..." }`. Store that string, never the signed URL.
3. Pass the `file_uri` as `result_uri` in `complete`. A transcript JSON uploads the same way and is
   passed as `transcript_uri`.
4. Limit: 90 MB per request. Larger exports need object storage (S3/R2) with presigned PUT, which
   is not configured yet, so keep renders under the cap until it is.

### Cleanup
Delete the job directory before calling `cleanup`. On failure, delete it too. Files left behind by
a crash are removed by the next job, which wipes its own directory on start.

## 9. The two connectivity commands

Run both on the Windows PC, in PowerShell, in the same session where `SAMARA_WORKER_TOKEN` is set.

**Command 1 — authenticated heartbeat (proves connectivity, token, identity, database write):**

```powershell
curl.exe -s -X POST https://samara-edit-flow.base44.app/api/public-routes/worker `
  -H "content-type: application/json" `
  -H "x-worker-token: $env:SAMARA_WORKER_TOKEN" `
  -d "{\"action\":\"heartbeat\",\"worker_id\":\"samara-win-01\",\"status\":\"idle\",\"telemetry\":{\"worker_version\":\"1.1.0\",\"model_status\":\"ok\"}}"
```

Expected: HTTP 200 with `{"worker":{...},"paused":false,"config":...,"queue_depth":0}`.
Then the Processing page shows the machine online.

**Command 2 — unauthenticated negative test (proves the gate):**

```powershell
curl.exe -s -o NUL -w "%{http_code}`n" -X POST https://samara-edit-flow.base44.app/api/public-routes/worker `
  -H "content-type: application/json" `
  -d "{\"action\":\"poll\",\"worker_id\":\"x\"}"
```

Expected: `401`.

Interpretation:

| Result | Meaning |
|--------|---------|
| 200 on command 1 | Endpoint deployed, token correct, identity correct, database writable |
| 401 on command 1 | Token differs from `WORKER_TOKEN`, or the header is malformed |
| 403 on command 1 | `worker_id` differs from `WORKER_ID`, character for character |
| 503 | A secret is unset in the app |
| 404 or HTML | The published build does not contain the route: republish |
| Anything but 401 on command 2 | The gate is not doing its job: stop and investigate |

## 10. Required backend secret names

| Secret | Required | Purpose |
|--------|----------|---------|
| `WORKER_TOKEN` | Yes | Shared secret the machine presents on every call. Unset → every request gets 503 |
| `WORKER_ID` | Yes | The single authorised machine identity. Unset → every request gets 503; mismatch → 403 |
| `S3_ENDPOINT` | For large files | Bucket endpoint, e.g. `https://<account>.r2.cloudflarestorage.com` |
| `S3_BUCKET` | For large files | Private bucket name. Never a public bucket |
| `S3_ACCESS_KEY_ID` | For large files | Bucket access key. Server-only, never sent to a browser or the worker |
| `S3_SECRET_ACCESS_KEY` | For large files | Bucket secret. Server-only |
| `S3_REGION` | No | `auto` for R2, the real region for S3 |
| `S3_FORCE_PATH_STYLE` | No | `true` by default; `false` for virtual-host style endpoints |

Both are set in the app's secrets, never in `config.json` and never in the browser. On the machine
the token lives in the environment variable `SAMARA_WORKER_TOKEN`, set at machine scope:

```powershell
setx /M SAMARA_WORKER_TOKEN "<the WORKER_TOKEN value>"
```

A new shell must show it (`$env:SAMARA_WORKER_TOKEN`). `config.json` holds `worker_id` only, and it
must equal `WORKER_ID` exactly.

Rotation: change the secret in the app, then update the machine variable, then restart the worker.
Between those two steps every call returns 401, which is expected and visible.

## 11. Verified versus unverified

Verified this audit:
- The kind-restricted claim: six automated tests (`node --test tests/worker-claim.test.js`, all
  passing) prove a `diagnostic` claim skips a higher-priority `ai_edit` job, that an empty
  diagnostic queue answers `queue_empty`, that `final_render` cannot take a diagnostic, and that
  the unrestricted claim keeps priority-then-FIFO ordering.
- The token gate runs before any data access: an unauthenticated POST returns 401 (observed).
- The published build carries the `job_kind` validation: an authenticated claim with an invalid
  `job_kind` returned `400 invalid_job_kind` on 29 December 2026. That check runs before reaping,
  before the pause check and before any database access, so it proves the deployed claim code
  without leasing a job.
- Terminal-state and cleanup idempotency rules: twelve automated tests
  (`node --test tests/worker-lifecycle.test.js`, all passing), alongside the six claim tests.
- Both secrets exist in the app.
- `WORKER_ID` is mandatory in code, and the multipart upload path requires the token (it does not
  pin `worker_id`; the token alone is enough there).

Not verified, and not claimed anywhere:
- Any authenticated request, from this environment or from the PC. The token value is a secret and
  was never available to the builder.
- The published build's behaviour for the other actions. Only the `job_kind` rejection is confirmed
  live; the rest of this document is read from the source that build was made from.
- The Rust engine's real CLI against the command templates.
- The Basalt model id, context window and structured-output behaviour.
- Timings for whisper.cpp, Basalt and FFmpeg on this hardware.
- Renders above 90 MB.

## 12. Diagnostic transcription test

Operator-only, one at a time, no project touched:

1. Processing page → **Diagnostic transcription test** → choose a short audio clip.
2. The browser uploads it privately (stored privately) and queues a `diagnostic` job.
3. The worker claims it, downloads it with a signed URL, runs the configured `transcribe_command`
   (whisper.cpp) on the file.
4. It normalises the transcript, uploads `transcript.json`, and sends the text with `complete`.
5. The backend stores it, records provenance, and `cleanup` completes the job.
6. The transcript and a link to the JSON appear in the panel.

This is the shortest honest proof that token, identity, claim, download, whisper.cpp and upload all
work together. There is no cloud transcription anywhere in the path.

## 13. File storage plane (large files)

Large media never passes through this endpoint. Base44 stays the control plane (accounts, projects,
settings, queue, claims, permissions, metadata); the bytes move between the browser or the machine
and a private S3-compatible bucket.

**Bucket setup (once, in the provider):**

1. Create a private bucket (no public access, no public bucket policy).
2. Create an S3 API token / access key scoped to that bucket.
3. Add a CORS rule for the app origin `https://samara-edit-flow.base44.app` allowing
   `PUT, GET, HEAD` on `*` with `ExposeHeaders: ETag` and `AllowedHeaders: *`. Without the exposed
   ETag the browser cannot complete a multipart upload.
4. Put the values in the app secrets listed in section 10.

**Customer upload path**

1. The browser asks the app for a session (`createMediaUpload`) with project, name, MIME and size.
2. The app checks ownership, allowed format, per-file limit, file count and project budget, then
   creates the object key server-side (`projects/<projectId>/<random>-<name>`).
3. Above the part size the app opens a multipart upload and returns short-lived presigned PUT URLs
   (25 at a time, more on demand). Below it, one presigned PUT.
4. The browser uploads each part directly to the bucket with real progress and per-part retries.
   Session id, key and completed part ETags are kept in local storage, so an interrupted upload
   resumes where it stopped.
5. The app completes the multipart upload, HEADs the object and refuses the file if the stored size
   differs from what was declared. Only then is the `MediaAsset` created, with `file_uri =
   s3://<key>`, `storage_key`, size, MIME type, checksum and the upload session id.

**Worker download path**

`claim` returns each source with `storage_key`, `size_bytes` and a one-hour signed `url`. The worker
downloads with a plain GET. If a URL expired mid-job it calls `media_url` for a fresh one. Media
ids, sizes and durations are always re-resolved from the project's own records, so a job can never
point at another project's file.

**Worker output path**

`output_session` → parts → `complete` with `output`, as described in 3.11–3.13. Renders are not
limited by the 90 MB endpoint; the ceiling is the configurable maximum render size (default 20 GB).

**Limits (admin, Storage page)**

Max file size, max project size, files per project, max render size, signed URL lifetime, part size
and retention are stored in `StorageSettings` and enforced server-side. Defaults: 20 GB per file,
100 GB per project, 50 files, 20 GB per render, one-hour URLs, 64 MB parts, 30-day retention.

**Cleanup**

Deleting a clip or a project deletes its objects. An upload session that is never completed expires;
the admin page aborts expired multipart uploads on demand (`sweepUploadSessions`), so abandoned
parts do not sit in the bucket forever.

**Verified against the live bucket**

Run against the configured bucket (`t3.storage.dev`, region `auto`, path style): HEAD bucket, object
listing, GetBucketLocation, presigned PUT and GET, HEAD object, multipart initiation, two-part upload
and completion with ETags, object deletion, and the CORS preflight from
`https://samara-edit-flow.base44.app` all pass. A 95,432,761-byte file (above the 90 MB endpoint
limit) was uploaded through `createUpload` and `finishUpload`, the stored size was verified server-side
and by HEAD, three 1 MiB ranges read back through a signed download URL matched the source bytes with
zero mismatches, a render was uploaded under `renders/<projectId>/`, delivered through the
customer-facing `outputUrl` function and read back byte-identical, and every test object, upload
session and record was removed afterwards with no leftover objects and no open multipart sessions.

**What this document still does not prove**

The worker-authenticated actions (`output_session`, `output_part`, `media_url` refresh) have not been
exercised from the Windows machine, because they require the worker token. The mechanics they call
were verified directly, and the delivery function was verified end to end, but the authenticated
contract itself remains unproven until the machine runs one real job.

---

## 14. Terminal states (corrected 29 December 2026)

A job that reached `completed`, `failed` or `cancelled` is final. Two defects made that untrue:

1. `cleanup` treated every non-cancelled job as a success, so `fail {retry:false}` followed by
   `cleanup` turned a failed job into `completed` and marked its project `ready`.
2. Every `cleanup` call incremented the machine's `jobs_completed`, so repeating it inflated the
   counter.

Both are fixed in `src/lib/worker/job-lifecycle.js` and covered by `tests/worker-lifecycle.test.js`.

| Action | Job status on entry | What the server does |
|---|---|---|
| `cleanup` | `queued`, `downloading`, `analysing`, `rendering`, `uploading`, `cleaning` | `completed`, `progress: 100`, `cleaned_at`, project `ready`, `jobs_completed` +1 |
| `cleanup` | `failed` | `cleaned_at` and a message only. Stays `failed`, project untouched, counter unchanged |
| `cleanup` | `cancelled` | `cleaned_at` and a message only. Stays `cancelled`, counter unchanged |
| `cleanup` | `completed` | Nothing written, `alreadyCompleted: true`, counter unchanged |
| `complete` | `completed` | Nothing written, `alreadyCompleted: true` |
| `complete` | `failed`, `cancelled` | `409 job_closed`, nothing written |
| `progress` | `cancelled` | `{ job, cancelled: true }`, nothing written, machine released |
| `progress` | `failed`, `completed` | `{ job, closed: true }`, nothing written, machine released |
| `fail` | `completed` | `{ job, alreadyCompleted: true }`, nothing written |
| `fail` | `failed`, `cancelled` | `{ job, closed: true }`, nothing written |

In every terminal case the machine is released (`status: idle`, `current_job_id` cleared), so a
worker that has just discovered a closed job is free to claim the next one.

**Safe terminal failure sequence:** `fail { retry: false }` then `cleanup`. The job ends `failed`,
its project is marked `failed`, the counter does not move, and no later call can turn it into
`completed`.

## 15. Diagnostic one-shot lifecycle

```text
Rust worker                                    Backend                         Bucket
    |                                             |                              |
    |-- POST heartbeat -------------------------->|  creates/updates the machine |
    |<-- 200 { paused, config, queue_depth } -----|  paused:true -> exit 0       |
    |                                             |                              |
    |-- POST claim { job_kind:"diagnostic" } ---->|  filter inside the query:    |
    |                                             |  status=queued,              |
    |                                             |  engine=production,          |
    |                                             |  kind=diagnostic             |
    |                                             |  then re-filter + priority,  |
    |                                             |  then FIFO by created_date   |
    |<-- 200 { job, payload.media[].url } --------|  signs a GET URL, 1 hour     |
    |    or { job:null, reason:"queue_empty" }    |  no attempt is burned        |
    |                                             |                              |
    |-- GET media url (no worker token) --------------------------------------->|
    |<--------------------------------------------- 200 audio bytes ------------|
    |                                             |                              |
    |-- POST progress {analysing, 20} ----------->|  lease renewed               |
    |<-- 200 { job } -----------------------------|                              |
    |                                             |                              |
    |   whisper.cpp runs locally, no network      |                              |
    |                                             |                              |
    |-- POST complete { transcript, provenance } >|  status -> cleaning, 95      |
    |<-- 200 { job.status:"cleaning" } -----------|  no project record created   |
    |                                             |                              |
    |-- POST cleanup { jobId } ------------------>|  status -> completed, 100    |
    |<-- 200 { job, worker } ---------------------|  jobs_completed +1           |
    |                                             |                              |
    exit 0

Failure path, at any step after the claim:

    |-- POST fail { error, retry:false } -------->|  status -> failed            |
    |<-- 200 { job.status:"failed" } -------------|                              |
    |-- POST cleanup { jobId } ------------------>|  stays failed                |
    |<-- 200 { job.status:"failed" } -------------|  counter unchanged           |
    exit 1
```

## 16. Diagnostic failure states

| Failure | Job state left behind | Correct worker behaviour | Final state |
|---|---|---|---|
| Source download fails: expired URL, 403, refused connection | `downloading`, lease running | Do not call `media_url` (it answers `media: []` for a diagnostic). Send `fail {retry:false}` then `cleanup` | `failed` |
| Claim payload has `url: null` | `downloading`, lease running | Treat as a download failure, `fail {retry:false}` | `failed` |
| Transcription fails: binary missing, model missing, non-zero exit | `analysing` | `fail {retry:false, error:"local_transcription_error: …"}` then `cleanup` | `failed` |
| `complete` never arrives (timeout, connection reset) | `analysing` if it never arrived, `cleaning` if it arrived and only the reply was lost | Retry `complete` once. A diagnostic repeat writes no project records. If it still fails, `fail {retry:false}` then `cleanup` | `completed` if the retry landed, otherwise `failed` |
| `complete` rejected `422 transcript_required` | unchanged, `analysing` | Fix the payload and resend, or `fail {retry:false}` | `completed` or `failed` |
| `complete` rejected `409 job_closed` | already `failed` or `cancelled` | Stop and call `cleanup`; it keeps the terminal status | unchanged |
| Operator cancels the job | `cancelled` | The next `progress` answers `{cancelled:true}`. Stop, delete the work directory, `cleanup` | `cancelled` |
| Network interruption, worker returns inside the lease | unchanged, `claimed_at` unchanged | Send `progress` to renew the lease, then resume the step | unchanged |
| Lease expires: 15 minutes without `progress` | still whatever it was | The next `poll` or `claim` requeues it while `attempts < 3`, otherwise fails it. Discard all local state: the job is no longer yours | `queued` or `failed` |
| Worker process crashes and restarts | same as an expired lease | On start, `claim` only. Never resume a job you did not just claim | `queued` or `failed` |
| The same diagnostic fails three times | `attempts` reaches 3 | Nothing further. The job is terminal | `failed` |

`attempts` is incremented at claim, so a diagnostic that fails three times ends `failed` with
`attempts: 3`. A failed diagnostic never marks a project failed: its `project_id` is the literal
`diagnostic` and that update is guarded.

## 17. Retry and idempotency guarantees

| Action | Idempotent | Safe to retry after a timeout | Effect of a repeat |
|---|---|---|---|
| `heartbeat` | yes | yes | Moves `last_seen_at` |
| `poll` | yes | yes | Reaps expired leases |
| `claim` | no | no | Leases a second job; normally answers `worker_busy` or `queue_empty` |
| `media_url` | yes | yes | None. A diagnostic answers `media: []` |
| `output_session` | no | no | A second multipart upload and a second `UploadSession` record |
| `output_part` | yes | yes | None |
| `progress` | yes | yes | Renews the lease. A call without `progress` resets it to 0 |
| `complete`, diagnostic | yes in effect | yes | Rewrites the transcript, returns to `cleaning`, creates no project records |
| `complete`, production before `cleanup` | no | no | A second render asset and a second project version |
| `complete` after `completed` | yes | yes | `alreadyCompleted: true` |
| `cleanup` | yes | yes | Counter increments on the first call only |
| `fail` | yes | yes | Terminal jobs are untouched |
| `log` | yes | yes | Duplicate log rows |

**Retry policy:** `attempts` is incremented at claim. `fail` requeues while `attempts < 3` unless
`retry:false`. An expired lease requeues once per reap under the same limit. Three attempts maximum,
then `failed`. Only `progress` renews the lease.
