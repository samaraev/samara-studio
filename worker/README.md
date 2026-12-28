# Samara Studio local processing worker (Windows)

This machine is the only place customer AI work runs. The cloud app never transcribes,
never plans an edit and never renders: it queues jobs, hands them out to this worker,
and stores what the worker produces.

## What it does, in order

1. Polls the backend over HTTPS and claims the oldest queued job (one heavy job at a time).
2. Downloads the job's original media using short-lived signed URLs.
3. Validates the files with `ffprobe` and extracts audio with local FFmpeg.
4. Runs your local Whisper engine for transcription with timestamps.
5. Runs your Rust analysis engine for speech and visual analysis.
6. Sends the analysis and the customer brief to the locally hosted model.
7. Validates the returned edit decisions against the real media durations.
8. Builds the EDL (through your Rust engine, or deterministically if no EDL command is set).
9. Renders with local FFmpeg, validates the output, uploads it and the EDL.
10. Deletes the temporary job directory, confirms cleanup, then claims the next job.

If the local model server is down, the job waits or fails with a `local_model_*` error.
If a required command is missing, the job fails with `local_engine_not_configured`.
Nothing is ever sent to a cloud AI provider.

## Install

1. Copy the folder to `C:\SamaraStudio\worker`.
2. Copy `config.example.json` to `config.json` and fill in the absolute paths of your
   Rust engine, whisper.cpp, FFmpeg and the local Basalt server (`http://127.0.0.1:8080/v1`,
   with the model id taken from `GET /v1/models`). Command templates accept these
   placeholders: `{audio}`, `{transcript}`, `{transcript_base}`, `{media_list}`,
   `{analysis}`, `{plan}`, `{edl}`, `{output}`, `{fps}`, `{workdir}`.

   `{transcript_base}` is the transcript path without `.json`, which is what whisper.cpp's
   `-oj -of` expects; the worker then reads `<base>.json` and normalises its segments.
3. Set the worker token as a machine environment variable:

   ```powershell
   setx /M SAMARA_WORKER_TOKEN "the same value as the app's WORKER_TOKEN secret"
   ```

   `config.json`'s `worker_id` must equal the app's `WORKER_ID` secret exactly. The
   endpoint authorises that one identity and answers 403 to any other.

4. Install the service (run PowerShell as Administrator):

   ```powershell
   .\install_service.ps1
   ```

   The script uses NSSM when it is installed, otherwise it registers a startup task
   that runs whether or not anyone is logged in.

## Run by hand (for the first test)

```powershell
$env:SAMARA_WORKER_TOKEN = "..."
python .\samara_worker.py .\config.json
```

The first heartbeat creates the machine record in the app, after which the operator's
Processing page shows it, its model status and its GPU.

## Single diagnostic run (`--once`)

`--once` heartbeats, claims exactly one job of an allowed kind, processes it, reports completion
or failure, cleans up and exits. If nothing is queued it exits normally. Use it to prove the
machine works before the continuous service is enabled.

```powershell
python .\samara_worker.py --once .\config.json
```

Exit code `0` means handled or nothing queued, `1` means the claim failed or the job did not
complete. It never starts polling.

## Which job kinds this worker claims

`config.json` sets `claim_kinds`. The default is `["diagnostic"]`, so a worker with no production
pipeline cannot take customer work. Every claim names the kind it wants and the backend filters
on that kind in the database before leasing; the worker also refuses a job whose kind is not the
one it asked for.

Only add `ai_edit` or `final_render` once that pipeline has been implemented and tested locally.
An unknown value stops the worker at startup with a clear message rather than being ignored.

## Diagnostic transcription test

The Processing page has a **Diagnostic transcription test** panel. It uploads one short
audio clip (stored privately), queues a `diagnostic` job, and the worker:

1. downloads the clip with a signed URL,
2. runs the configured transcription command on it,
3. uploads `transcript.json` and the plain text,
4. cleans its work directory and confirms cleanup.

The owner sees the transcript in the panel. This is the fastest proof that the token, the
worker identity, the claim, the download, whisper.cpp and the upload all work, without
touching a customer project.

## Settings from the dashboard

Model settings saved on the Processing page are stored on the machine record and returned
with every heartbeat and poll. The worker applies them over `config.json` at startup and on
each poll (`model.base_url`, `model.model`, `context_length`, `timeout_seconds`), so the
control is not cosmetic. Empty fields are ignored and the file's value stays.

Cancellation is final: if the operator cancels a job, the next progress call returns
`cancelled`, the worker stops that job, deletes its files and confirms cleanup.

## Honest limits

- The command templates are the integration point. This worker cannot know your Rust
  engine's real CLI, so the defaults are placeholders until you paste your actual
  arguments. No fallback engine is bundled.
- Uploads go through the app endpoint, which accepts up to 90 MB per render. Longer
  renders need the R2 presigned upload, which is not configured yet.
- Logs rotate in the configured `log_dir`; the last lines are also pushed to the
  Processing page.
