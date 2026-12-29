# Storage and retention

## Storage plane

Two layers, and the app may only touch the first:

- **Tigris (cloud, private bucket).** Customer uploads and rendered files. All access is through
  short-lived presigned URLs minted server-side. No permanent public URL exists, and no bucket
  credential ever reaches a browser.
- **The 1 TB local drive on the production machine.** Owned by the local engine. Base44 cannot read
  it, and nothing in this app assumes otherwise.

Base44 private-file storage is still used for two narrow things: the 90 MB fallback on the legacy
upload action, and transcripts in the diagnostic flow. It is **not** the media plane.

## Source policy (browser and server, one rule)

`src/lib/clips/requirements.js`:

| Rule | Value |
|---|---|
| Maximum file size | 10 GB |
| Minimum duration | 15 seconds |
| Maximum duration | 60 minutes |
| Minimum short side | 720 px |
| Clips per project | 10 |
| Concurrent uploads | 2 |

The browser refuses a clip before uploading it, and `createUpload` / `finishUpload` enforce the same
rules server-side. A source refused at completion is deleted from the bucket, its session is closed
as `failed` with the reason, and the customer is told why. A rejected file can therefore never
quietly consume a storage allowance.

Horizontal and vertical sources are both accepted: the rule is on the short side, not the shape.

## Delivery retention

`src/lib/storage/retention.js` (rules) and `src/lib/retention/plan.js` (planner):

- A delivery nobody downloaded expires **14 days** after it was produced.
- A delivery that was downloaded expires **72 hours** after the last verified download.
- Every later verified download resets that clock.
- A project with an active job is **never** eligible, whatever the dates say.
- A delivery with no known date is kept and reported as unresolved rather than guessed at.
- **Original uploads are never part of a retention run.** Only the delivered file is considered.

Both windows are configurable in `PlatformSettings` and are shown to the customer as a date on the
project page.

## Verified downloads

`recordDeliveryDownload`:

1. Reads the project through the caller's own client, so row-level security decides visibility.
2. Requires the delivery URI to resolve to an object key.
3. HEADs the object; if it is missing, nothing is recorded.
4. Only then increments `download_count` and sets `last_downloaded_at`.

A stale database row therefore cannot keep a missing delivery alive for another 72 hours, and a
failed or unauthorised download cannot reset the timer.

## Operator retention dashboard (`/retention`, admin only)

- Live scan of real delivery records, grouped into expired, retained, protected by an active job and
  unresolved.
- Estimated reclaimable bytes, taken from recorded render sizes.
- Tigris object key, customer, project, last verified download and deadline per row.
- **Dry run** writes a `RetentionRun` with `mode: dry_run` and deletes nothing.
- **Deletion** exists in code but is blocked twice: `PlatformSettings.deletion_enabled` is `false`
  by default, and the request must also carry an explicit confirmation. A blocked attempt is
  recorded as `status: blocked` with `error: deletion_disabled` and an audit entry with
  `result: refused`.
- Deletion history shows scanned, eligible, deleted, failed and freed bytes per run.

Nothing runs on a schedule, and no deletion was executed in this pass.

## Limits

`StorageSettings` holds the operator limits (per file, per project, files per project, render size,
signed URL lifetime, part size, retention days). Defaults: 20 GB per file, 100 GB per project,
50 files, 20 GB per render, one-hour URLs, 64 MB parts.

## Known gaps

- The sweep is manual and operator-driven; there is no scheduled job.
- `result_size_bytes` is the estimate used for reclaimable space. A missing size reports zero rather
  than guessing.
- Abandoned multipart uploads are only aborted when the operator runs the storage sweep.
- The 90 MB legacy upload path should be removed once Tigris is guaranteed in every environment.
