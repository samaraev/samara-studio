// Source-media policy for the customer flow. One source of truth: the browser uses it for the
// pre-flight check and the upload hint, the server enforces it when an upload session is created
// and again when the upload is completed. Nothing here touches storage, the database or the clock.

export const GIB = 1024 * 1024 * 1024;

export const MAX_FILE_BYTES = 10 * GIB; // 10 GB per source file
export const MIN_DURATION_SECONDS = 15;
export const MAX_DURATION_SECONDS = 60 * 60; // 60 minutes
export const MIN_SHORT_SIDE = 720; // 720p or better, horizontal or vertical
export const MAX_CLIPS_PER_PROJECT = 10;
export const MAX_CONCURRENT_UPLOADS = 2;

export const VIDEO_MIME = [
  "video/mp4",
  "video/quicktime",
  "video/x-matroska",
  "video/webm",
  "video/x-msvideo",
];

function formatGigabytes(bytes) {
  return `${(bytes / GIB).toFixed(bytes % GIB === 0 ? 0 : 1)} GB`;
}

function fail(code, message) {
  return { ok: false, code, message };
}

// kind defaults to video because that is the only thing the customer flow accepts as a source.
// Audio stays allowed for transcript uploads, so the video-only rules are skipped for it.
export function checkSource({
  mime,
  sizeBytes,
  durationSeconds,
  width,
  height,
  kind = "video",
  clipsInProject = 0,
} = {}) {
  if (kind === "video" && mime && !VIDEO_MIME.includes(mime)) {
    return fail("unsupported_format", `That file type cannot be edited. Send MP4, MOV, MKV, WebM or AVI.`);
  }

  if (Number.isFinite(sizeBytes) && sizeBytes > MAX_FILE_BYTES) {
    return fail(
      "source_too_large",
      `That file is ${formatGigabytes(sizeBytes)}. The limit is ${formatGigabytes(MAX_FILE_BYTES)} per source file.`,
    );
  }

  if (kind === "video" && Number.isFinite(durationSeconds) && durationSeconds > 0) {
    if (durationSeconds < MIN_DURATION_SECONDS) {
      return fail(
        "source_too_short",
        `That clip is ${Math.round(durationSeconds)} seconds long. The minimum is ${MIN_DURATION_SECONDS} seconds.`,
      );
    }
    if (durationSeconds > MAX_DURATION_SECONDS) {
      return fail(
        "source_too_long",
        `That clip is ${Math.round(durationSeconds / 60)} minutes long. The maximum is ${MAX_DURATION_SECONDS / 60} minutes.`,
      );
    }
  }

  if (
    kind === "video" &&
    Number.isFinite(width) &&
    Number.isFinite(height) &&
    width > 0 &&
    height > 0 &&
    Math.min(width, height) < MIN_SHORT_SIDE
  ) {
    return fail(
      "source_too_small",
      `That clip is ${Math.round(width)}x${Math.round(height)}. The short side must be at least ${MIN_SHORT_SIDE} pixels.`,
    );
  }

  if (Number.isFinite(clipsInProject) && clipsInProject >= MAX_CLIPS_PER_PROJECT) {
    return fail(
      "too_many_clips",
      `This video already has ${MAX_CLIPS_PER_PROJECT} clips. Delete one before adding another.`,
    );
  }

  return { ok: true };
}

// What the upload panel shows before a file is chosen.
export function sourcePolicy() {
  return {
    maxFileBytes: MAX_FILE_BYTES,
    maxFileLabel: formatGigabytes(MAX_FILE_BYTES),
    minDurationSeconds: MIN_DURATION_SECONDS,
    maxDurationSeconds: MAX_DURATION_SECONDS,
    maxDurationMinutes: MAX_DURATION_SECONDS / 60,
    minShortSide: MIN_SHORT_SIDE,
    maxClipsPerProject: MAX_CLIPS_PER_PROJECT,
    maxConcurrentUploads: MAX_CONCURRENT_UPLOADS,
  };
}