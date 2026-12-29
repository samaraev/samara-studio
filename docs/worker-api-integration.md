# Worker API integration contract (v5)

The worker API itself was **not modified** in this pass: authentication, claim filtering, the lease
and the lifecycle state machine are exactly as they were. This document records the contract the
platform depends on and what the local engine still owes it.

Endpoint: `POST https://samara-edit-flow.base44.app/api/public-routes/worker`
Auth: `x-worker-token: $WORKER_TOKEN` (or `Authorization: Bearer`), plus `worker_id` equal to
`WORKER_ID`. The full request/response reference is the in-app Worker API Audit page and
`src/content/worker-api-audit.md`.

## What the platform sends

`claim` returns a job whose payload carries everything the engine needs:

```json
{
  "job": {
    "id": "…", "kind": "ai_edit", "project_id": "…",
    "payload": {
      "project": { "id": "…", "name": "…", "aspect_ratio": "9:16", "width": 1080, "height": 1920,
                   "fps": 30, "language": "ru", "brief": "…" },
      "media": [ { "id": "…", "url": "https://…signed…", "duration_seconds": 42.5,
                   "width": 1920, "height": 1080, "fps": 30, "storage_key": "projects/…" } ],
      "output": { "width": 1080, "height": 1920, "fps": 30 }
    }
  }
}
```

Media ids, sizes and durations are always re-resolved from the project's own `MediaAsset` records,
so a job can never point at another customer's file. Signed URLs live for one hour; `media_url`
issues fresh ones.

## What the platform expects back

| Engine result | Call | Effect on the customer |
|---|---|---|
| Progress | `progress` with `status`, `progress`, `stage`, `message` | The percentage and stage shown on the project page |
| Edit plan | `complete` with `edl` + `provenance` | Timeline, captions and a `ProjectVersion` written |
| Rendered file | `output_session` → parts → `complete` with `output` | Object completed and HEADed, render asset stored, `Project.preview_uri` set |
| Transcript (diagnostic) | `complete` with `transcript` | Transcript stored on the job; no project touched |
| Failure | `fail { retry:false }` then `cleanup` | Job ends `failed`, project marked `failed` |
| Cleanup | `cleanup` | Job `completed`, machine released, `jobs_completed` incremented once |

A terminal job cannot be revived: `progress`, `complete` and `fail` refuse a `completed`, `failed`
or `cancelled` job, and `cleanup` never turns a failure into a success.

## Customer-side status mapping

The app maps `RenderJob.status` straight into the UI:

- `queued` → queued for the machine
- `downloading`, `analysing` → "analysing"
- `rendering`, `uploading`, `cleaning` → "rendering"
- `completed` with `Project.preview_uri` → delivered
- `failed` → failed, with the job's own error text
- `cancelled` → cancelled

`ProgressStages` adds the worker's online state (a heartbeat in the last 90 s) and says plainly when
the machine is offline or paused, instead of pretending to progress.

## Duplicate submission protection

`queueRenderJob` refuses a second job while one is active for the same project, and refuses while a
completed job has not been cleaned up yet. Token charging, when enabled, uses the idempotency key
`spend:job:<jobId>` so a retried call cannot charge twice.

## What the engine must still provide

1. **Incremental re-render contract** — one action that accepts a change descriptor (cover frame,
   caption word removal, trim, overlay) and returns a new render without redoing analysis. Until it
   exists the app must not offer those controls as working.
2. **Hook line** — returned as text on the job result so the customer can review it.
3. **Edit report** — which pauses, repetitions and false starts were removed, so the review screen
   can show the reasoning instead of an unexplained cut.
4. **Caption styling acknowledgement** — the renderer must honour the stored `edit_settings`
   (font, colour, size, position, highlight, word-by-word), or the styling UI is a lie.
5. **Speaker-aware reframing and dynamic zoom** driven by the same settings object.
6. **Machine-readable rejections** using the app's own codes (`source_too_long`, `source_too_small`,
   `unsupported_format`) so both sides say the same thing.

## Verification status

No job was created, claimed or processed in this pass. The worker stayed paused and production job
`6b32cb36072ae96e4784e085` stayed queued at attempts 0. The integration above is read from the
worker route source and its tests, not from a live run.
