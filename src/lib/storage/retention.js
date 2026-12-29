// Delivery retention policy. Pure: no database, no storage, no clock of its own, so the rule can
// be tested and shown to the customer before anything is ever deleted.
//
// The rules the product asks for:
// - a delivery that was never downloaded expires 14 days after it was produced
// - a delivery that was downloaded expires 72 hours after the last verified download
// - every later download resets that 72-hour clock
// - an active or processing project is never deleted

export const UNDOWNLOADED_DAYS = 14;
export const AFTER_DOWNLOAD_HOURS = 72;

export const ACTIVE_JOB_STATUSES = [
  "queued",
  "downloading",
  "analysing",
  "rendering",
  "uploading",
  "cleaning",
];

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

const toTime = (value) => {
  if (!value) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
};

// deliveredAt: when the finished file was produced (the job's completed_at, or the project's
// processing timestamp). lastDownloadedAt: the last verified download, if there was one.
export function retentionFor({
  previewUri,
  jobStatus,
  deliveredAt,
  lastDownloadedAt,
  now = Date.now(),
  undownloadedDays = UNDOWNLOADED_DAYS,
  afterDownloadHours = AFTER_DOWNLOAD_HOURS,
} = {}) {
  if (!previewUri) return { state: "keep", reason: "no_delivery", deleteAfter: null };

  if (ACTIVE_JOB_STATUSES.includes(jobStatus)) {
    return { state: "keep", reason: "active", deleteAfter: null };
  }

  const downloaded = toTime(lastDownloadedAt);
  if (downloaded) {
    const deleteAfter = downloaded + afterDownloadHours * HOUR_MS;
    return {
      state: now >= deleteAfter ? "expire" : "keep",
      reason: "downloaded",
      deleteAfter: new Date(deleteAfter).toISOString(),
    };
  }

  const delivered = toTime(deliveredAt);
  if (!delivered) return { state: "keep", reason: "unknown_delivery_time", deleteAfter: null };

  const deleteAfter = delivered + undownloadedDays * DAY_MS;
  return {
    state: now >= deleteAfter ? "expire" : "keep",
    reason: "never_downloaded",
    deleteAfter: new Date(deleteAfter).toISOString(),
  };
}

// A later successful download moves the deadline out again, which is why this is a function of the
// download time and not of the delivery time.
export function nextDeletionAt({ lastDownloadedAt, deliveredAt } = {}) {
  const downloaded = toTime(lastDownloadedAt);
  if (downloaded) return new Date(downloaded + AFTER_DOWNLOAD_HOURS * HOUR_MS).toISOString();
  const delivered = toTime(deliveredAt);
  if (!delivered) return null;
  return new Date(delivered + UNDOWNLOADED_DAYS * DAY_MS).toISOString();
}