import test from "node:test";
import assert from "node:assert/strict";
import {
  AFTER_DOWNLOAD_HOURS,
  UNDOWNLOADED_DAYS,
  nextDeletionAt,
  retentionFor,
} from "../src/lib/storage/retention.js";

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const delivered = "2026-12-01T10:00:00.000Z";
const deliveredMs = new Date(delivered).getTime();

test("a project with no delivery is never expired", () => {
  const verdict = retentionFor({ previewUri: null, jobStatus: "completed", deliveredAt: delivered });
  assert.equal(verdict.state, "keep");
  assert.equal(verdict.reason, "no_delivery");
});

test("an active job keeps the project, even long after delivery", () => {
  const verdict = retentionFor({
    previewUri: "s3://renders/x.mp4",
    jobStatus: "rendering",
    deliveredAt: delivered,
    now: deliveredMs + 400 * DAY,
  });
  assert.equal(verdict.state, "keep");
  assert.equal(verdict.reason, "active");
});

test("an undownloaded delivery expires after 14 days", () => {
  const before = retentionFor({
    previewUri: "s3://renders/x.mp4",
    jobStatus: "completed",
    deliveredAt: delivered,
    now: deliveredMs + (UNDOWNLOADED_DAYS - 1) * DAY,
  });
  assert.equal(before.state, "keep");

  const after = retentionFor({
    previewUri: "s3://renders/x.mp4",
    jobStatus: "completed",
    deliveredAt: delivered,
    now: deliveredMs + UNDOWNLOADED_DAYS * DAY,
  });
  assert.equal(after.state, "expire");
  assert.equal(after.reason, "never_downloaded");
  assert.equal(after.deleteAfter, new Date(deliveredMs + UNDOWNLOADED_DAYS * DAY).toISOString());
});

test("a downloaded delivery expires 72 hours after the last download", () => {
  const downloadedAt = new Date(deliveredMs + 2 * DAY).toISOString();
  const within = retentionFor({
    previewUri: "s3://renders/x.mp4",
    jobStatus: "completed",
    deliveredAt: delivered,
    lastDownloadedAt: downloadedAt,
    now: deliveredMs + 2 * DAY + (AFTER_DOWNLOAD_HOURS - 1) * HOUR,
  });
  assert.equal(within.state, "keep");
  assert.equal(within.reason, "downloaded");

  const past = retentionFor({
    previewUri: "s3://renders/x.mp4",
    jobStatus: "completed",
    deliveredAt: delivered,
    lastDownloadedAt: downloadedAt,
    now: deliveredMs + 2 * DAY + AFTER_DOWNLOAD_HOURS * HOUR,
  });
  assert.equal(past.state, "expire");
});

test("a later download resets the deadline instead of leaving it in the past", () => {
  const firstDownload = new Date(deliveredMs + 2 * DAY).toISOString();
  const laterDownload = new Date(deliveredMs + 10 * DAY).toISOString();

  const afterFirst = nextDeletionAt({ deliveredAt: delivered, lastDownloadedAt: firstDownload });
  const afterLater = nextDeletionAt({ deliveredAt: delivered, lastDownloadedAt: laterDownload });

  assert.ok(new Date(afterLater).getTime() > new Date(afterFirst).getTime());
  assert.equal(
    afterLater,
    new Date(new Date(laterDownload).getTime() + AFTER_DOWNLOAD_HOURS * HOUR).toISOString(),
  );

  const verdict = retentionFor({
    previewUri: "s3://renders/x.mp4",
    jobStatus: "completed",
    deliveredAt: delivered,
    lastDownloadedAt: laterDownload,
    now: deliveredMs + 11 * DAY,
  });
  assert.equal(verdict.state, "keep");
});

test("an unknown delivery time keeps the project rather than guessing", () => {
  const verdict = retentionFor({ previewUri: "s3://renders/x.mp4", jobStatus: "completed" });
  assert.equal(verdict.state, "keep");
  assert.equal(verdict.reason, "unknown_delivery_time");
});