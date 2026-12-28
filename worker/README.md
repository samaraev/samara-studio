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

1. Copy the folder to `C:\SamaraWorker`.
2. Copy `config.example.json` to `config.json` and fill in the absolute paths of your
   Rust engine, FFmpeg and the local model server. Command templates accept these
   placeholders: `{audio}`, `{transcript}`, `{media_list}`, `{analysis}`, `{plan}`,
   `{edl}`, `{output}`, `{fps}`, `{workdir}`.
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

## Honest limits

- The command templates are the integration point. This worker cannot know your Rust
  engine's real CLI, so the defaults are placeholders until you paste your actual
  arguments. No fallback engine is bundled.
- Uploads go through the app endpoint, which accepts up to 90 MB per render. Longer
  renders need the R2 presigned upload, which is not configured yet.
- Logs rotate in `C:\SamaraWorker\logs\worker.log`; the last lines are also pushed to
  the Processing page.
