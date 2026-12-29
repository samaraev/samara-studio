# Customer platform handover, 29 December 2026

Scope of this pass: the customer-facing app at https://samara-edit-flow.base44.app.
Worker API v5 (authentication, claim logic, lifecycle state machine) was **not** modified.
Production job `6b32cb36072ae96e4784e085` and project `test 1` were **not** touched.
Worker `samara-win-01` stayed paused throughout; no job was created, claimed or processed.

---

## 1. Files and components inspected

Application and shell

- `src/routes/__root.jsx`, `src/routes/_authed.jsx`, `src/components/shell/AppShell.jsx`
- `src/routes/_authed/index.jsx` (dashboard), `create.jsx`, `projects.new.jsx`,
  `projects.$projectId.jsx`, `jobs.jsx`, `editor.$projectId.jsx`, `processing.jsx`,
  `storage.jsx`, `preferences.jsx`, `audit.jsx`
- `src/components/project/MediaUploader.jsx`, `JobTimeline.jsx`, `ProgressStages.jsx`,
  `VersionList.jsx`
- `src/components/StatusBadge.jsx`, `src/components/processing/*`, `src/components/audit/WorkerContract.jsx`

Data and server

- `base44/entities/Project.jsonc`, `MediaAsset`, `RenderJob`, `ProjectVersion`, `UploadSession`,
  `StorageSettings`, `Worker`, `WorkerLog`
- `src/lib/server-fns.js` (all functions), `src/lib/storage-fns.js`, `src/lib/storage/limits.js`,
  `src/lib/storage/service.server.js`, `src/lib/storage/s3.server.js`, `src/lib/storage/sigv4.js`,
  `src/lib/storage/media-storage.js`, `src/lib/upload/direct-upload.js`
- `src/lib/worker/claim-queue.js`, `src/lib/worker/job-lifecycle.js` (read only),
  `src/routes/api/public-routes/worker.js` (read only), `worker-audit.js`
- `src/lib/edit/presets.js`, `src/lib/media/analysis.js`, `src/lib/media/probe.js`,
  `src/lib/i18n/dictionary.js`, `src/lib/i18n/index.jsx`, `src/lib/auth-middleware.js`
- `tests/*.test.js`, `worker/README.md`, `worker/config.example.json`, `docs/*.md`

## 2. Files changed

| File | Change |
|---|---|
| `src/lib/clips/requirements.js` | **New.** Pure source-media policy: 10 GB per file, 15 s to 60 min, 720p short side, 10 clips per project, 2 concurrent uploads, `checkSource()` and `sourcePolicy()`. |
| `src/lib/storage/retention.js` | **New.** Pure delivery retention policy: 14 days undownloaded, 72 hours after the last verified download, active jobs never expire. |
| `src/lib/storage/service.server.js` | Enforces the source policy at session creation and at completion; deletes a refused object instead of leaving it in the bucket; adds `recordDeliveryDownload()`. |
| `src/lib/storage-fns.js` | Adds the `recordDeliveryDownload` server function. |
| `src/components/project/MediaUploader.jsx` | Pre-flight validation before upload, policy line in the upload panel, concurrency taken from the policy. |
| `src/routes/_authed/projects.$projectId.jsx` | Records a download on the delivery link and shows the retention deadline. |
| `src/lib/i18n/dictionary.js` | `upload.policy` and `delivery.retention`, English and Russian. |
| `base44/entities/Project.jsonc` | Adds `last_downloaded_at` and `download_count`. All existing fields and RLS preserved. |
| `tests/clip-requirements.test.js` | **New.** 13 tests. |
| `tests/retention.test.js` | **New.** 6 tests. |
| `docs/customer-platform-handover.md` | **New.** This report. |

## 3. Backend functions changed

- `createMediaUpload` → `createUpload`: now also applies the clip policy (10 clips per project,
  10 GB per file) on top of the operator's `StorageSettings`. Rejections carry a stable `code`
  (`too_many_clips`, `source_too_large`) and a customer-readable message.
- `completeMediaUpload` → `finishUpload`: after the size check against the stored object, the
  duration and resolution are validated. A refused source is deleted from the bucket, the upload
  session is closed as `failed` with the reason, and the caller gets the same message.
- `recordDeliveryDownload`: **new**. Verifies ownership, HEADs the delivered object, and only then
  increments `download_count` and sets `last_downloaded_at`.
- Unchanged: every worker API action, `queueRenderJob`, `queueDiagnosticJob`, `cancelRenderJob`,
  `retryJob`, `runTestWorkerStep`, `setWorkerPaused`, `sweepUploadSessions`, project and media
  deletion, editor save and versioning.

## 4. Database entities changed

- `Project`: added `last_downloaded_at` (date-time) and `download_count` (number). Nothing else
  changed; the row-level rules are identical, so a customer still sees only their own projects.
- No other entity was modified. No records were created, edited or deleted during this pass.

## 5. Features implemented

1. **One source-media policy for client and server.** The browser refuses an oversized, too short,
   too long or too small clip before uploading, and the server enforces the same rules. This closes
   the gap where a 40-minute or 300 MB-tall source could enter a project.
2. **Orphan-free refusals.** A source refused at completion is removed from Tigris and its session
   is closed as failed, so a refused file cannot quietly consume the customer's allowance.
3. **Ten-clip cap per project** enforced at session creation.
4. **Delivery download tracking** with a real object check, so the retention clock cannot be
   extended by a stale database row.
5. **Customer-visible retention deadline** on the project page, in both languages.
6. **Upload panel states the limits** the customer is held to, in both languages.
7. **Two concurrent uploads** (already present, now derived from the single policy constant).

Verified as already working before this pass and left alone: registration and sign-in, project
creation, resumable multipart upload to Tigris with progress, job queueing with duplicate-run
protection, live status polling, preview playback, signed download, project history, account
preferences, the admin processing and storage pages.

## 6. Tests performed and exact results

```
node --test tests/*.test.js
tests 44   pass 44   fail 0
```

- `tests/clip-requirements.test.js`: 13 pass. Covers 1080p vertical and 1920x1080 horizontal
  acceptance, the 10 GB boundary on both sides, the 15 s and 60 min boundaries, the 720p short
  side, an unsupported container, the eleventh clip, audio exemption, a missing duration or
  resolution, and the published policy values.
- `tests/retention.test.js`: 6 pass. Covers no delivery, an active job, expiry at exactly 14 days,
  expiry at exactly 72 hours after a download, a later download moving the deadline, and an
  unknown delivery time being kept rather than guessed.
- `tests/storage.test.js`: 7 pass, `tests/worker-claim.test.js`: 6 pass,
  `tests/worker-lifecycle.test.js`: 12 pass. These are the pre-existing suites, unchanged.

`npm run build` completes with no errors after every change.

Not tested against live infrastructure in this pass: no upload was performed, no object was
written or deleted, no job was created. The server-side paths are compiled and unit-covered at the
policy level, but the bucket round-trip was last verified on 28 December 2026.

## 7. Remaining issues

1. **Retention deletion is not automated.** The policy and the deadline are implemented and shown,
   but nothing deletes expired objects yet. That is deliberate: a destructive sweep over customer
   media should be switched on by the operator, not by an unattended change.
2. **Token pricing, packages, promo codes and referrals do not exist.** No payment provider is
   connected to the app, so checkout cannot be built yet.
3. **The lightweight editor on the finished clip does not exist**: cover frame, caption-word
   deletion, trim and overlay all need engine support and a re-render contract.
4. **No hook-line field.** The engine does not produce one yet, so no field was added.
5. **The dashboard was not redesigned in this pass.** It works and was left untouched to avoid
   regressions in a live app.
6. **The small-file fallback still uploads through Base44 private storage** when the Tigris secrets
   are missing. They are present, so it is inactive, but it contradicts the storage policy and
   should be removed once the bucket is guaranteed.
7. **No end-to-end run has ever completed** because the worker is paused by design.
8. Duplicate submission is prevented server-side for jobs (one active job per project) and by
   disabled buttons in the UI; there is no idempotency key on project creation.

## 8. Local engine integration requirements

For the features this pass did not build, the local Samara engine must first provide:

- **Context-aware pause removal, repetition and false-start detection, meaningful pause
  preservation.** The worker must return the cut list with reasons in the EDL so the app can show
  what changed.
- **Hook line.** The engine must return the chosen opening line as text on the job result; the app
  then needs one field to store and display it.
- **Word and line captions with styling.** The caption styling the app already stores in
  `edit_settings` (font, colour, size, position, highlight, word-by-word) must be honoured by the
  renderer, otherwise the picker would be a lie.
- **Speaker-aware vertical reframing and dynamic zoom**, driven by `edit_settings.video`.
- **Incremental re-render contract.** One new job kind or an action on the existing kind that
  accepts a change descriptor (cover frame, caption word removal, trim range, overlay) and returns
  a new result without redoing analysis. Until it exists, those controls must stay disabled and the
  request must be queued as pending, never silently ignored.
- **A machine-readable source-policy rejection**, so a file refused by the engine reports the same
  codes the app uses (`source_too_long`, `source_too_small`, `unsupported_format`).

## 9. Security concerns

- **Ownership.** Every storage entry point goes through `assertProject`, which reads the project
  through the caller's own client, so row-level security decides visibility. Signing a bare URI is
  additionally restricted to files that belong to that project.
- **No permanent URLs.** All reads are signed and short-lived (one hour maximum, capped by
  `signed_url_seconds`). No bucket credential ever reaches the browser.
- **No secrets in the UI or logs.** Nothing added this pass reads `WORKER_TOKEN`, `WORKER_ID` or
  any `S3_*` value.
- **Download recording is not a trust boundary.** It confirms the object exists before counting a
  download; it cannot prove a browser finished a transfer. Treat it as an intent signal.
- **A future retention sweep must be service-role, idempotent and refuse to run on active or
  processing projects.** It should delete objects before records, and log every deletion.
- **The legacy 90 MB Base44 private-storage fallback** is still reachable when the bucket is
  unconfigured; it should be removed once Tigris is guaranteed.
- **Upload sessions expire after one hour** and are swept on demand; abandoned multipart uploads
  are aborted by that sweep, not automatically.

## 10. Recommended next development steps

1. Install a payment provider and build the token layer: wallet, ledger, packages with rouble and
   dollar prices, promo codes, referral rewards. This is the largest missing commercial block.
2. Build the operator-controlled retention sweep on top of `src/lib/storage/retention.js`, behind a
   confirmation, with a dry-run count first.
3. Agree the incremental re-render contract with the Rust side, then add the finished-clip editor
   with its controls disabled until the contract is live.
4. Add the hook line to the job result and surface it on the project page.
5. Remove the Base44 private-storage fallback from the upload path.
6. Redesign the dashboard as the customer home: recent videos, delivery deadlines, next action.
7. Run the first genuine end-to-end job once the worker is unpaused and the engine commands are
   confirmed against the real binary.
