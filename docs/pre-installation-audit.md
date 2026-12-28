# Samara Studio — pre-installation audit

**Subject:** installing the Windows processing worker on the owner's Windows 11 machine
(MSI Vector A16 HX, RTX 5070 Ti 12 GB, 32 GB RAM).
**Scope:** installation readiness of the worker contract, the backend, and the machine.
This is not a feature audit; the build report at `/report` covers the application.
**Date:** 28 December 2026.
**Method:** inspection of `src/routes/api/public-routes/worker.js`,
`src/lib/server-fns.js`, `worker/samara_worker.py`, `worker/config.example.json`,
`worker/install_service.ps1` and the Worker, WorkerLog, RenderJob and Project schemas.
No request from the machine has been executed; nothing below is a runtime result.

---

## Verdict

**Not ready to install.** The backend contract and the worker secrets are in place, but
six items still block the first real job, and none of them can be closed from inside the
application.

| # | Blocker | Closed by |
|---|---------|-----------|
| 1 | The app is not published, so there is no address for the worker to call. | Publish, then set `base_url` in `config.json`. |
| 2 | The four Rust engine commands in `config.json` are templates; flags may not match the real CLI. | `--help` on each subcommand, then correct the templates. |
| 3 | The local model endpoint and id (`http://127.0.0.1:1234/v1`, `basalt-qwen`) are placeholders. | `GET /v1/models` on the running server. |
| 4 | Version fields are empty, so provenance would record blanks. | Fill `versions` in `config.json`. |
| 5 | A render above 90 MB is refused by the upload endpoint after the render succeeded. | Keep renders under the cap, or configure object storage. |
| 6 | No job has ever been claimed, transcribed, planned, rendered or uploaded by this code. | The acceptance run in section 6. |

---

## 1. Enforced by the backend today

Verified by reading the code, not by observing a run.

- **Token.** The endpoint answers `503 worker_token_not_configured` until `WORKER_TOKEN`
  is set, and `401` on a wrong token. It is a server route; no browser request reaches it.
- **One machine.** `WORKER_ID` is required (`503 worker_id_not_configured` if unset) and
  the body's `worker_id` must equal it, otherwise `403 worker_not_authorised`. No second
  worker, no provider fallback and no cloud AI path exists in the codebase.
- **One heavy job.** A claim is refused while any production job is `downloading`,
  `analysing`, `rendering`, `uploading` or `cleaning`, and until the previous job records
  `cleaned_at`.
- **Order.** Higher operator `priority` first, then oldest `created_date`. Otherwise FIFO.
- **Lease.** A claim older than 15 minutes is reaped on the next poll: requeued while
  attempts remain, then failed visibly. Three attempts maximum.
- **Media.** Handed out as one-hour signed URLs. The worker never holds storage credentials.
- **Completion.** An `ai_edit` without an EDL is rejected with `422 edl_required`. Media ids
  that do not belong to the project are dropped, and name, duration, dimensions and fps are
  rewritten from the project's own media records before conversion to a FreeCut timeline.
- **Output.** Uploaded into private storage (stored privately) and attached to the job.
- **Provenance.** Provider `local_windows`, worker id and version, model id, transcription,
  visual, Rust, EDL and render engines, timestamps, source asset ids and output are written
  on completion.
- **Access.** Worker, WorkerLog and the Processing page are admin-only; customers see only a
  summary of whether the machine is online.
- **Pause.** Honoured by the endpoint, not only by the interface.

---

## 2. Machine prerequisites

Run each of these on the laptop before installing.

- [ ] Admin PowerShell on Windows 11. The installer exits otherwise.
- [ ] `python --version` → 3.12.x at `C:\Python312\python.exe` (the installer's default path).
- [ ] `ffmpeg -version` and `ffprobe -version` at the absolute paths you put in `config.json`.
- [ ] The Rust engine binary exists, and each subcommand answers `--help`:
      `transcribe`, `analyze`, `build-edl`, `render`. Compare every flag with the templates.
- [ ] `curl http://127.0.0.1:1234/v1/models` returns the id you put in `model.model`.
- [ ] `nvidia-smi` shows the RTX 5070 Ti with 12 GB.
- [ ] Free space in `work_dir`: at least three times the largest project, never under 60 GB.
- [ ] `setx /M SAMARA_WORKER_TOKEN "<secret>"`, then a new shell shows it. It must not appear
      in `config.json`.
- [ ] `config.json` `worker_id` equals the `WORKER_ID` secret, character for character.
- [ ] `config.json` `base_url` equals the published app address.

---

## 3. Configuration to fill

| Key | Meaning |
|-----|---------|
| `base_url` | Published app address. Not the preview address. |
| `worker_id` | Must equal the `WORKER_ID` secret. |
| `worker_name`, `machine` | Labels shown in the operator pages. |
| `work_dir`, `log_dir` | Absolute paths outside Program Files. |
| `poll_seconds` | How often the worker asks for work. Ten is a reasonable start. |
| `ffmpeg`, `ffprobe` | Absolute paths. |
| `model.base_url`, `model.model` | Local OpenAI-compatible server and its model id. |
| `model.api_key` | Blank for a localhost server. |
| `model.context_length`, `timeout_seconds`, `max_tokens`, `temperature` | Planning limits. |
| `engine.*_command` | The four commands. Placeholders: `{audio}`, `{transcript}`, `{media_list}`, `{analysis}`, `{plan}`, `{edl}`, `{output}`, `{fps}`, `{workdir}`. |
| `versions.*` | The strings provenance will show. Leave none blank. |

The token is read from the `SAMARA_WORKER_TOKEN` environment variable only.

---

## 4. Security posture at install time

- The worker only makes outbound HTTPS requests to the app. No inbound port is opened, and
  the model server stays bound to localhost.
- The token lives in a machine-scope environment variable; the config file carries no secret.
- Media travels as signed URLs that expire in an hour; the machine holds no storage keys.
- Only the pinned machine identity is served. Any other caller is refused before touching the
  queue.
- Customer data never leaves the machine for AI: there is no model gateway, transcription
  service or external inference call anywhere in the app.
- Residual risk to accept knowingly: the token grants full queue access to whoever holds it,
  so it must not be pasted into chat, logs or a shared file. Rotating it means updating the
  secret and the machine variable together.

---

## 5. Installation sequence

1. Publish the app, then set `base_url`.
2. Copy `worker/` to `C:\SamaraWorker`; copy `config.example.json` to `config.json`; fill it in.
3. `setx /M SAMARA_WORKER_TOKEN "<secret>"` from an admin shell.
4. `.\install_service.ps1` as Administrator (NSSM when present, otherwise a startup task).
5. Open the Processing page: the machine should appear online within one poll interval.

---

## 6. Acceptance evidence

| # | Step | Expected evidence |
|---|------|-------------------|
| A | Service starts | `logs\worker.log` shows the base URL and worker id; Processing shows online. |
| B | Telemetry | GPU name, VRAM, RAM, disk, model status and latency filled in. |
| C | Job queued | Processing lists the job as `queued`; project status `analysing`. |
| D | Claim | Status `downloading`, `worker_id` and `claimed_at` set, attempts incremented. |
| E | Download | Progress rises; the log names each downloaded file. |
| F | Transcription | Engine version recorded; no cloud call in the browser network tab. |
| G | Analysis and plan | `local_model_*` absent; the plan references real media ids. |
| H | EDL | Project gains a timeline, a version, and provenance naming your machine and model. |
| I | Render | Progress through `rendering`; output file created locally. |
| J | Upload | `result_uri` set; project preview points at it. |
| K | Cleanup | `cleaned_at` set; the work directory is empty. |
| L | Second job | Waits until K, then claims. |
| M | Isolation | A second customer's project never appears in the first customer's queue. |
| N | Offline | With the service stopped, jobs stay queued and no other provider is used. |
| O | Restart | After a Windows restart the service returns and reconciles without duplicates. |

---

## 7. Failure modes

| Symptom | Meaning |
|---------|---------|
| `503 worker_token_not_configured` | `WORKER_TOKEN` secret missing. |
| `503 worker_id_not_configured` | `WORKER_ID` secret missing. |
| `403 worker_not_authorised` | `config.json` `worker_id` differs from the secret. |
| Queued job, machine offline | Worker not running, wrong token, or `base_url` unreachable. |
| `local_engine_not_configured` | An engine command is empty or its binary is missing. No retry. |
| `local_model_*` | Model server down or id wrong. No retry, no fallback provider. |
| `413 file_too_large` | Render above 90 MB. |
| Claim refused: previous job not cleaned | The last job did not confirm cleanup. |

---

## 8. Not covered

- No timing is known. Whisper, the model call and FFmpeg have never run here, so queue waits
  stay unpredictable until the first real job.
- The editor uses FreeCut's schema and utilities, not its React component tree.
- No S3/R2 credentials, so uploads pass through the endpoint and the 90 MB cap applies.
- Browser analysis is deterministic (metadata, waveform, silence, scene cuts). It is not AI.
- Keyframes, effects, masks and EQ are preserved in project data but not editable.
- If the laptop is off, jobs wait. That is the architecture, not a fault.

---

## 9. Sign-off

- [ ] App published, `base_url` updated.
- [ ] Engine flags matched to `--help`.
- [ ] Model id from `/v1/models`.
- [ ] Version strings filled.
- [ ] Token at machine scope, absent from the file.
- [ ] `worker_id` equals `WORKER_ID`.
- [ ] Disk and GPU confirmed.
- [ ] One short test clip with speech ready.
- [ ] Operator signed in with the Processing page open.
- [ ] Rollback understood: stop the service; jobs stay queued and are never sent elsewhere.
