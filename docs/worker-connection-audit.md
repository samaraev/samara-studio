# Samara Studio — live Windows worker connection audit

**Production app:** https://samara-edit-flow.base44.app
**Worker endpoint:** `POST https://samara-edit-flow.base44.app/api/public-routes/worker`
**Machine:** Windows 11, RTX 5070 Ti 12 GB, 32 GB RAM, Rust worker at `C:\SamaraStudio`
**Local engines:** whisper.cpp (CPU), Basalt at `http://127.0.0.1:8080/v1`, FFmpeg
**Date:** 28 December 2026

## 0. What was actually tested

| Check | Result |
|-------|--------|
| Secrets `WORKER_TOKEN`, `WORKER_ID` exist in the app | Yes (platform state) |
| `POST /api/public-routes/worker` with no token, on the app's own runtime | **401 `{"error":"unauthorized"}`** — auth runs before any data access |
| `GET` on the endpoint, production and app runtime | 200 HTML in both. The route has no GET handler and falls through to the app shell, so a GET says nothing about deployment. **The GET probe is inconclusive.** |
| Authenticated call (heartbeat / claim / complete) | **Not performed.** The token value is a server-side secret and is not available to the builder, so no successful connectivity is claimed anywhere in this report. |
| Worker running on the Windows machine | Not yet. Nothing in this report is a runtime result from that machine. |

Because this audit changed the endpoint itself (new job kind, cancellation, telemetry), the
published build is now older than the code. **Republish before testing**, then run the two
commands in section 9.

## 1. Status of every requested capability

### Implemented and deployed
- Nothing can be confirmed as live in the published build: production GET is inconclusive and
  no authenticated call was possible. Treat the endpoint as *deployed but unproven*.

### Implemented and working on the app runtime (verified this turn)
- Token gate (401 proven), single-machine identity gate, FIFO claim with priority, single heavy
  job, 15-minute lease with reaping, signed media delivery, EDL validation and conversion,
  provenance recording, private output storage, admin-only worker pages.

### Implemented this turn, not yet deployed (requires republish)
- `diagnostic` job kind: one audio file in, transcript out, no project touched.
- Transcript upload and storage (`result_transcript`, `result_uri`).
- Worker learns about cancellation; a cancelled job can no longer be revived or completed.
- Whisper and FFmpeg health in telemetry (`transcription_status`, `render_status`).
- Dashboard model settings are now applied by the worker, not just stored.
- whisper.cpp transcript normalisation, so its JSON feeds the planner.

### Was broken, fixed this turn
- **Cancellation was not final.** The customer could cancel, and the worker's next progress call
  overwrote `cancelled` back to `analysing`. Now `progress` returns `{"cancelled":true}` and the
  worker stops, deletes its files and confirms cleanup.
- **Cleanup resurrected cancelled jobs.** `cleanup` set every job to `completed`. It now leaves a
  cancelled job cancelled and only releases the machine.
- **Diagnostic/administrative paths could throw** on a job with no project (`cancelRenderJob`).
  Guarded.

### Missing, still
- Object storage (S3/R2) for renders above 90 MB. No credentials exist, so the endpoint's
  90 MB per-request cap stands and **a large export is rejected after the render succeeded**.
- A worker-side record of *why* a job was retried beyond `attempts` and `error`.
- Any proof that the Rust engine's real CLI matches the command templates.

### Requires configuration on the machine
- `worker_id` in `config.json` = the `WORKER_ID` secret.
- `SAMARA_WORKER_TOKEN` at machine scope.
- Model id from `GET http://127.0.0.1:8080/v1/models` (the example says `basalt`).
- Absolute paths to whisper.cpp, the Rust engine, FFmpeg, and the version strings.

## 2. Authentication

```
POST /api/public-routes/worker
x-worker-token: <WORKER_TOKEN>            (or: Authorization: Bearer <WORKER_TOKEN>)
content-type: application/json
```

Every JSON body must also carry `"worker_id": "<WORKER_ID secret>"`.

| Status | Body | Cause |
|--------|------|-------|
| 401 | `{"error":"unauthorized"}` | Token missing or wrong |
| 503 | `{"error":"worker_token_not_configured", ...}` | `WORKER_TOKEN` not set |
| 503 | `{"error":"worker_id_not_configured", ...}` | `WORKER_ID` not set |
| 403 | `{"error":"worker_not_authorised", ...}` | `worker_id` does not match `WORKER_ID` |
| 400 | `{"error":"invalid_json"}` / `{"error":"unknown_action"}` / `{"error":"jobId_required"}` | Malformed request |
| 413 | `{"error":"file_too_large", "message": ...}` | Upload above 90 MB |
| 422 | `{"error":"edl_required" \| "invalid_edl" \| "empty_timeline" \| "transcript_required"}` | Completion without usable payload |

There is no separate registration call: the first `heartbeat` creates the machine record.
Identity is a secret, so an ordinary customer cannot become a worker: the token never reaches a
browser, and the identity is not guessable from the app.

## 3. Contract

### heartbeat
```json
{ "action": "heartbeat", "worker_id": "samara-win-01", "status": "idle",
  "current_job_id": "", "jobs_completed": 0,
  "telemetry": { "worker_version": "1.1.0", "model_id": "basalt",
    "model_status": "ok", "transcription_status": "ok", "render_status": "ok",
    "gpu_name": "NVIDIA GeForce RTX 5070 Ti Laptop GPU",
    "gpu_memory_total_mb": 12282, "gpu_memory_used_mb": 512,
    "ram_total_mb": 32768, "ram_used_mb": 12000, "cpu_load_pct": 21,
    "disk_free_gb": 412.5, "transcription_engine": "whisper.cpp ggml-base" },
  "lines": [ { "level": "info", "stage": "boot", "message": "worker started" } ] }
```
Response: `{ "worker": {...}, "paused": false, "config": {...}, "queue_depth": 3 }`
`config` carries the dashboard's model settings; the worker applies them over `config.json`.

### poll
```json
{ "action": "poll", "worker_id": "samara-win-01", "telemetry": {...} }
```
Response: `{ "reaped": [], "paused": false, "queue_depth": 1, "config": {...}, "jobs": [ { "id": "...", "kind": "ai_edit", "project_id": "...", "created_date": "...", "priority": 0, "brief": "..." } ] }`
Poll also reaps expired leases. It does not claim.

### claim
```json
{ "action": "claim", "worker_id": "samara-win-01", "telemetry": {...} }
```
Response, claimed:
```json
{ "job": { "id": "...", "kind": "ai_edit", "status": "downloading", "progress": 5,
    "attempts": 1, "claimed_at": "2026-12-28T19:00:00.000Z",
    "brief": "60 second cut for Instagram",
    "payload": { "project": { "id": "...", "name": "...", "aspect_ratio": "9:16",
        "width": 1080, "height": 1920, "fps": 30, "language": "ru", "brief": "..." },
      "media": [ { "id": "...", "name": "clip.mp4", "kind": "video",
        "file_uri": "private://...", "url": "https://...signed...", "duration_seconds": 42.5 } ],
      "output": { "width": 1080, "height": 1920, "fps": 30 } } },
  "config": {...} }
```
Not claimed: `{ "job": null, "reason": "queue_empty" | "worker_busy" | "paused" | "project_missing" | "no_media", "message": "..." }`

Rules: one heavy job at a time; a claim is refused until the previous job records cleanup;
order is priority desc, then `created_date` asc.

### progress (also renews the lease)
```json
{ "action": "progress", "worker_id": "...", "jobId": "...", "status": "rendering",
  "progress": 80, "stage": "render", "message": "Rendering with local FFmpeg",
  "lines": [ { "level": "info", "stage": "render", "message": "frame 1200/1800" } ] }
```
Response: `{ "job": {...} }`, or when the operator cancelled: `{ "job": {...}, "cancelled": true }`.
The worker must stop on `cancelled` and call `cleanup`. Every progress call renews the 15-minute
lease; there is no separate renew action.

### complete
```json
{ "action": "complete", "worker_id": "...", "jobId": "...",
  "result_uri": "private://.../render.mp4",
  "output_asset_id": "private://.../render.mp4",
  "source_asset_ids": ["asset-id"],
  "edl": { "fps": 30, "tracks": [...], "clips": [...] },
  "provenance": { "worker_version": "1.1.0", "model_id": "basalt",
    "transcription_engine": "whisper.cpp ggml-base", "render_engine": "ffmpeg",
    "rust_engine_version": "...", "edl_version": "1" } }
```
Response: `{ "job": {...}, "versionId": "...", "durationFrames": 1800 }`.
Idempotent: a repeat returns `{ "job": {...}, "alreadyCompleted": true }`.
`ai_edit` without `edl` → 422. Foreign media ids are dropped; durations and dimensions are
rewritten from the project's own records.

### complete (diagnostic)
```json
{ "action": "complete", "worker_id": "...", "jobId": "...",
  "transcript": "Привет, это проверка связи.",
  "transcript_uri": "private://.../transcript.json",
  "source_asset_ids": ["diag-..."], "provenance": {...} }
```
Response: `{ "job": {...} }`. No project is touched. Missing transcript → 422.

### cleanup
```json
{ "action": "cleanup", "worker_id": "...", "jobId": "..." }
```
Response: `{ "job": {...}, "worker": {...} }`. Sets `completed` + `cleaned_at`, frees the machine,
marks the project ready. A cancelled job stays cancelled.

### fail
```json
{ "action": "fail", "worker_id": "...", "jobId": "...",
  "error": "local_model_error: HTTP 500",
  "retry": false,
  "lines": [ { "level": "error", "stage": "plan", "message": "..." } ] }
```
Response: `{ "job": {...}, "retryScheduled": false, "worker": {...} }`.
Requeued while `attempts < 3` and `retry !== false`; otherwise `failed` and the project fails.

### log
```json
{ "action": "log", "worker_id": "...", "lines": [ { "level": "warn", "stage": "audio", "message": "..." } ] }
```
Response: `{ "stored": 1 }`. Max 40 lines per call.

### upload (multipart)
```
POST /api/public-routes/worker
x-worker-token: ...
action=upload, jobId=<id>, worker_id=<id>, file=<binary>
```
Response: `{ "file_uri": "private://...", "name": "render.mp4", "size": 81234567, "content_type": "video/mp4" }`
Cap: 90 MB per request. Above it: 413 with a message naming the size.

### cancellation
There is no worker-facing cancel action by design. The customer or the operator cancels in the
app; the worker finds out on its next `progress` call and stops. A queued job that is cancelled is
simply never claimed.

### statuses
`queued → downloading → analysing → rendering → uploading → cleaning → completed`, plus `failed`
and `cancelled`. Lease expiry requeues (attempts < 3) or fails.

## 4. Security verification

| Requirement | Finding |
|-------------|---------|
| `WORKER_TOKEN` configured | Yes, as a backend secret |
| `WORKER_ID` configured | Yes, and mandatory: unset → 503 for every request |
| Auth checked server-side | Yes, first statement of the handler, before any entity access. Proven live: 401 |
| Customer cannot impersonate a worker | Token is a server secret, never sent to a browser; identity is separate and pinned |
| Worker operations closed to customers | The route requires the token; Worker, WorkerLog and Processing pages are admin-only by RLS and by role checks in the server functions |
| Job ownership enforced | RenderJob/Project/MediaAsset are owner-or-admin on read, update and delete; the worker API runs as service role but only acts on jobs it claimed and only with the pinned identity |
| Signed URLs expire | Media 3600 s, transcript link 600 s, both minted server-side per request |
| Outputs private | `UploadPrivateFile` for renders, transcripts and customer media; no public bucket URLs |
| Tokens never in frontend code | Verified by search: only secret *names* appear in copy; the value is read with `secrets.get` inside the server route |

Residual risk to accept knowingly: whoever holds the token controls the queue, so it must not be
pasted into chat, logs or a shared file. Rotating it means updating the secret and the machine
variable together.

## 5. Storage and file transfer

- Customer uploads: private, via `UploadPrivateFile` (stored privately).
- Worker downloads: one-hour signed URLs issued inside `claim`; the machine holds no credentials.
- Transcript upload: same private endpoint, `application/json`, then referenced as `transcript_uri`.
- Render upload: private endpoint, 90 MB per request. **Large exports are not supported yet.**
  Precise fix: connect S3/R2, add the bucket secrets, and give the worker a presigned PUT so the
  file never passes through the app. Until then, keep renders under the cap.
- Cleanup: the worker deletes its job directory before calling `cleanup`; a job that fails is
  deleted in the same way; expired leases are requeued or failed so the queue never blocks. Files
  orphaned by a machine crash are removed by the next job, which wipes its own directory on start.

## 6. Owner dashboard (Processing page)

Now shown: online/offline and paused state, last heartbeat, worker id, worker version, current job,
queue with stage and progress, RAM, CPU load, GPU name, VRAM, disk free, Whisper status, Basalt
status and latency, FFmpeg status, engine and version strings, last successful job, last error,
recent jobs, and the worker log.

Settings: the model endpoint, model id, context length and timeout are stored on the machine
record, returned on every heartbeat and poll, and applied by the worker over `config.json`. Pause
is enforced by the endpoint, not by the UI. Retry and cancel act on real jobs.

Not on the page: a per-job history of engine versions (it lives in `provenance` on the job and the
project).

## 7. Diagnostic test job

Processing page → **Diagnostic transcription test** → pick a short audio clip.

1. The browser uploads it privately and queues a `diagnostic` job (operator only, one at a time).
2. The worker claims it, downloads it with a signed URL.
3. It runs the configured `transcribe_command` (whisper.cpp) on the file.
4. It normalises the transcript, uploads `transcript.json`, and sends the text with `complete`.
5. The backend marks the job, records provenance and cleanup completes it.
6. The transcript appears in the panel, with a link to the JSON file.

No project is created or modified, and no cloud transcription exists in the path.

## 8. Exact steps to prove connectivity

**1. Republish the app** (Publish button). The endpoint changes in this audit are not live before
that.

**2. From the Windows machine**, with the token in the environment:

```powershell
curl.exe -s -X POST https://samara-edit-flow.base44.app/api/public-routes/worker ^
  -H "content-type: application/json" ^
  -H "x-worker-token: $env:SAMARA_WORKER_TOKEN" ^
  -d "{\"action\":\"heartbeat\",\"worker_id\":\"samara-win-01\",\"status\":\"idle\",\"telemetry\":{\"worker_version\":\"1.1.0\",\"model_status\":\"ok\"}}"
```

Expected: `{"worker":{...},"paused":false,"config":null,"queue_depth":0}` and the machine appears
online on the Processing page. A 401 means the token differs; 403 means `worker_id` differs; 503
means a secret is unset.

**3. Negative test from anywhere** (proves the gate):

```powershell
curl.exe -s -o NUL -w "%{http_code}`n" -X POST https://samara-edit-flow.base44.app/api/public-routes/worker -H "content-type: application/json" -d "{\"action\":\"poll\",\"worker_id\":\"x\"}"
```

Expected: `401`.

**4. Start the worker** (`python .\samara_worker.py .\config.json`) and run the diagnostic test
from the Processing page. A transcript in the panel is the first real end-to-end proof.

## 9. Changes made in this audit

| File | Change |
|------|--------|
| `src/routes/api/public-routes/worker.js` | Diagnostic claim and completion, transcript storage, `cancelled` on progress, cleanup keeps cancellations, Whisper/FFmpeg telemetry |
| `src/lib/server-fns.js` | `queueDiagnosticJob` (operator only, one at a time), diagnostic diagnostics list, cancel guard |
| `src/components/processing/DiagnosticPanel.jsx` | New panel: upload, queue, live status, transcript, JSON link |
| `src/components/processing/WorkerPanel.jsx` | Whisper and FFmpeg status, current job, last heartbeat, CPU |
| `base44/entities/RenderJob.jsonc` | `diagnostic` kind, `result_transcript` |
| `base44/entities/Worker.jsonc` | `transcription_status`, `render_status` |
| `worker/samara_worker.py` | Diagnostic job, whisper.cpp normalisation, cancellation stop, server-config override, engine health |
| `worker/config.example.json` | Basalt on :8080, whisper.cpp template, `C:\SamaraStudio` paths, versions |

## 10. Not verified

- Any authenticated request, from this environment or from the machine.
- The real Rust engine CLI against the templates.
- The Basalt model id, context window and structured-output behaviour.
- Timings for whisper.cpp, Basalt and FFmpeg on this hardware.
- Renders above 90 MB.
- The published build containing any of this audit's changes.
