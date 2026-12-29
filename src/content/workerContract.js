// The worker API contract as shown on the audit page, contract version 5.
// Keep it in step with src/routes/api/public-routes/worker.js, src/lib/worker/claim-queue.js and
// src/lib/worker/job-lifecycle.js. The downloadable document carries the same contract in full,
// including every JSON schema and the storage plane.

export const WORKER_CONTRACT = {
  version: "5",
  updated: "29 December 2026",
  blocks: [
    {
      kind: "h3",
      text: "Endpoint and authentication",
    },
    {
      kind: "list",
      items: [
        "One URL for every operation: POST /api/public-routes/worker. The operation is the action field in the JSON body, never the path.",
        "The header x-worker-token, or Authorization: Bearer, must equal the WORKER_TOKEN secret. Wrong or missing gives 401 unauthorized; an unset secret gives 503.",
        "worker_id in the body must equal the WORKER_ID secret character for character, otherwise 403 worker_not_authorised. An unset secret gives 503.",
        "The token authenticates a worker; the body's worker_id pins which machine. Both are required on every JSON action.",
        "The multipart upload path checks the token only. It does not pin worker_id.",
        "Unknown action gives 400 unknown_action, unparsable JSON gives 400 invalid_json.",
      ],
    },
    {
      kind: "h3",
      text: "Actions",
    },
    {
      kind: "table",
      columns: ["Action", "Required fields", "Returns"],
      rows: [
        ["heartbeat", "worker_id, optional telemetry and lines", "worker, paused, config, queue_depth"],
        ["poll", "worker_id", "reaped, paused, queue_depth, config, jobs[]"],
        ["claim", "worker_id, optional job_kind", "job leased with signed media, or job null with a reason"],
        ["media_url", "worker_id, jobId, optional mediaIds", "media[] with fresh one-hour signed URLs"],
        ["output_session", "worker_id, jobId, size", "mode, key, uploadId, partSize, partsTotal, parts"],
        ["output_part", "worker_id, jobId, key, uploadId, partNumber", "partNumber, url"],
        ["progress", "worker_id, jobId", "job, or cancelled true, or closed true"],
        ["complete", "worker_id, jobId, transcript or edl or output", "job, versionId, durationFrames"],
        ["cleanup", "worker_id, jobId", "job, worker"],
        ["fail", "worker_id, jobId, error", "job, retryScheduled, worker"],
        ["log", "worker_id, lines[]", "stored"],
      ],
    },
    {
      kind: "h3",
      text: "Diagnostic-only claim",
    },
    {
      kind: "list",
      items: [
        "job_kind accepts ai_edit, final_render or diagnostic. Any other value is rejected with 400 invalid_job_kind before any database access.",
        "The kind is filtered inside the database query (status queued, engine production, kind diagnostic) before anything is leased, and the returned page is re-checked before the job is taken.",
        "Order is priority descending, then created_date ascending. A diagnostic claim therefore skips a higher-priority ai_edit.",
        "Nothing of that kind waiting gives 200 with job null and reason queue_empty. No attempt is burned.",
        "Omitted, null or blank job_kind means any kind, which keeps the production worker compatible.",
        "A claim is refused with reason paused while the operator has paused claims, and with reason worker_busy while any production job is downloading, analysing, rendering, uploading or cleaning.",
      ],
    },
    {
      kind: "h3",
      text: "Diagnostic versus production",
    },
    {
      kind: "table",
      columns: ["", "diagnostic", "ai_edit / final_render"],
      rows: [
        ["project_id", "the literal diagnostic", "the real project"],
        ["Media", "payload.media, signed at claim", "the project's MediaAsset rows, signed at claim"],
        ["media_url", "answers an empty media list", "answers the project's assets"],
        ["complete needs", "a transcript or a transcript_uri", "an edl for ai_edit, an output object for a render"],
        ["Project records", "none created", "project updated, version created, render asset attached"],
        ["Ends at", "cleaning, then completed", "uploading or cleaning, then completed"],
      ],
    },
    {
      kind: "h3",
      text: "Terminal states",
    },
    {
      kind: "table",
      columns: ["Action", "Status on entry", "Effect"],
      rows: [
        ["cleanup", "queued through cleaning", "completed, progress 100, project ready, counter +1"],
        ["cleanup", "failed", "cleaned_at only. Stays failed, project untouched, counter unchanged"],
        ["cleanup", "cancelled", "cleaned_at only. Stays cancelled, counter unchanged"],
        ["cleanup", "completed", "nothing written, alreadyCompleted true, counter unchanged"],
        ["complete", "failed or cancelled", "409 job_closed, nothing written"],
        ["complete", "completed", "alreadyCompleted true, nothing written"],
        ["progress", "failed or completed", "closed true, nothing written"],
        ["progress", "cancelled", "cancelled true, nothing written"],
        ["fail", "completed, failed or cancelled", "alreadyCompleted or closed, nothing written"],
      ],
    },
    {
      kind: "p",
      text: "A failed job never becomes completed. The safe terminal failure sequence is fail with retry false, then cleanup: the job ends failed, the counter does not move, and cleanup is idempotent on repeat.",
    },
    {
      kind: "h3",
      text: "One-shot diagnostic lifecycle",
    },
    {
      kind: "code",
      text: `worker                                 backend
  |-- heartbeat ---------------------->|  paused true -> exit 0
  |<-- paused, config, queue_depth ----|
  |-- claim {job_kind:"diagnostic"} -->|  query filter, then re-filter
  |<-- job + signed media URL ---------|  or job null + reason -> exit 0
  |-- GET media URL (no token) ---------------------> bucket
  |<--------------------------------------- audio bytes
  |-- progress {analysing, 20} -------->|  lease renewed
  |   whisper.cpp runs locally         |
  |-- complete {transcript} ---------->|  status -> cleaning, 95
  |<-- job ----------------------------|  no project record created
  |-- cleanup ------------------------>|  status -> completed, 100
  |<-- job + worker -------------------|  counter +1
  exit 0

failure, any step after the claim:
  |-- fail {retry:false} ------------->|  status -> failed
  |-- cleanup ------------------------>|  stays failed
  exit 1`,
    },
    {
      kind: "h3",
      text: "Diagnostic failure states",
    },
    {
      kind: "table",
      columns: ["Failure", "Left behind", "Worker does"],
      rows: [
        ["Download fails or the URL is null", "downloading, lease running", "fail with retry false, then cleanup"],
        ["Transcription fails", "analysing", "fail with retry false, then cleanup"],
        ["complete times out", "analysing, or cleaning if only the reply was lost", "retry complete once, then fail and cleanup"],
        ["complete rejected 409", "already failed or cancelled", "stop and cleanup, the status is kept"],
        ["Operator cancels", "cancelled", "stop on cancelled true, cleanup"],
        ["Network drops inside the lease", "unchanged", "progress to renew, then resume"],
        ["Lease expires after 15 minutes", "requeued or failed by the reaper", "discard local state, claim again"],
        ["Third failure", "attempts reaches 3", "nothing, the job is terminal"],
      ],
    },
    {
      kind: "h3",
      text: "Retry and idempotency",
    },
    {
      kind: "table",
      columns: ["Action", "Idempotent", "Effect of a repeat"],
      rows: [
        ["heartbeat, poll, media_url, output_part, log", "yes", "none beyond telemetry"],
        ["claim", "no", "leases another job, usually worker_busy or queue_empty"],
        ["output_session", "no", "a second multipart upload and a second session record"],
        ["progress", "yes", "renews the lease, a call without progress resets it to 0"],
        ["complete, diagnostic", "yes in effect", "rewrites the transcript, no project records"],
        ["complete, production before cleanup", "no", "a second render asset and a second project version"],
        ["complete after completed", "yes", "alreadyCompleted true"],
        ["cleanup", "yes", "counter increments on the first call only"],
        ["fail", "yes", "terminal jobs are untouched"],
      ],
    },
    {
      kind: "h3",
      text: "Error responses",
    },
    {
      kind: "table",
      columns: ["Status", "error", "When"],
      rows: [
        ["400", "invalid_job_kind", "claim with an unknown job_kind"],
        ["400", "unknown_action, invalid_json, jobId_required", "malformed request"],
        ["401", "unauthorized", "token missing or wrong"],
        ["403", "worker_not_authorised", "worker_id differs from the WORKER_ID secret"],
        ["403", "job_not_yours", "storage action on another worker's job"],
        ["409", "job_closed", "complete or output_session on a closed job"],
        ["413", "output_too_large, file_too_large", "size above the configured maximum"],
        ["422", "invalid_output_key, output_missing, transcript_required, edl_required, invalid_edl, empty_timeline", "the payload cannot be accepted"],
        ["503", "worker_token_not_configured, worker_id_not_configured, storage_not_configured", "a secret is missing"],
      ],
    },
    {
      kind: "p",
      text: "The downloadable document carries every JSON schema, the storage plane, the secret names and the verification record. Nothing in it contains a secret value, a token or a signed URL.",
    },
  ],
};