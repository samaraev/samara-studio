import test from "node:test";
import assert from "node:assert/strict";
import { objectKeyFromUri, planRetention } from "../src/lib/retention/plan.js";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.parse("2026-12-29T12:00:00Z");
const iso = (ms) => new Date(ms).toISOString();

const delivery = (overrides = {}) => ({
  projectId: "p1",
  name: "Launch teaser",
  previewUri: "s3://bucket/renders/p1/render.mp4",
  deliveredAt: iso(NOW - 20 * DAY),
  lastDownloadedAt: null,
  bytes: 1000,
  jobStatus: "completed",
  ...overrides,
});

test("an s3 uri yields its key and a legacy file yields nothing", () => {
  assert.equal(objectKeyFromUri("s3://bucket/renders/p1/a.mp4"), "renders/p1/a.mp4");
  assert.equal(objectKeyFromUri("private://abc/render.mp4"), null);
  assert.equal(objectKeyFromUri(null), null);
});

test("a project without a delivery is never eligible", () => {
  const { rows, summary } = planRetention({
    deliveries: [delivery({ previewUri: null, deliveredAt: null })],
    now: NOW,
  });
  assert.equal(summary.eligible, 0);
  assert.equal(rows[0].reason, "no_delivery");
  assert.equal(rows[0].actionable, false);
});

test("a delivery nobody downloaded expires after 14 days", () => {
  const { summary, rows } = planRetention({ deliveries: [delivery()], now: NOW });
  assert.equal(summary.eligible, 1);
  assert.equal(summary.reclaimableBytes, 1000);
  assert.equal(rows[0].state, "expire");
  assert.equal(rows[0].reason, "never_downloaded");
});

test("a fresh undownloaded delivery is kept", () => {
  const { summary } = planRetention({
    deliveries: [delivery({ deliveredAt: iso(NOW - 13 * DAY) })],
    now: NOW,
  });
  assert.equal(summary.eligible, 0);
});

test("a download moves the deadline to 72 hours later", () => {
  const recent = planRetention({
    deliveries: [delivery({ lastDownloadedAt: iso(NOW - 71 * HOUR) })],
    now: NOW,
  });
  assert.equal(recent.summary.eligible, 0);
  assert.equal(recent.rows[0].reason, "downloaded");

  const old = planRetention({
    deliveries: [delivery({ lastDownloadedAt: iso(NOW - 73 * HOUR) })],
    now: NOW,
  });
  assert.equal(old.summary.eligible, 1);
});

test("a later download resets the timer again", () => {
  const { summary } = planRetention({
    deliveries: [delivery({ lastDownloadedAt: iso(NOW - 10 * HOUR), deliveredAt: iso(NOW - 60 * DAY) })],
    now: NOW,
  });
  assert.equal(summary.eligible, 0);
});

test("an active job blocks deletion even when the deadline passed", () => {
  const { rows, summary } = planRetention({
    deliveries: [delivery({ jobStatus: "rendering" })],
    now: NOW,
  });
  assert.equal(summary.eligible, 0);
  assert.equal(summary.blockedActive, 1);
  assert.equal(rows[0].reason, "active");
});

test("a delivery with no known date is kept and counted as unresolved", () => {
  const { rows, summary } = planRetention({
    deliveries: [delivery({ deliveredAt: null, lastDownloadedAt: null })],
    now: NOW,
  });
  assert.equal(summary.eligible, 0);
  assert.equal(summary.unresolved, 1);
  assert.equal(rows[0].reason, "unknown_delivery_time");
});

test("a legacy private file is reported but never actionable", () => {
  const { rows, summary } = planRetention({
    deliveries: [delivery({ previewUri: "private://abc/render.mp4" })],
    now: NOW,
  });
  assert.equal(rows[0].state, "expire");
  assert.equal(rows[0].actionable, false);
  assert.equal(summary.eligible, 0);
});

test("reclaimable bytes only count what can actually be deleted", () => {
  const { summary } = planRetention({
    deliveries: [
      delivery({ projectId: "a", bytes: 1000 }),
      delivery({ projectId: "b", bytes: 500, previewUri: "private://x/y.mp4" }),
      delivery({ projectId: "c", bytes: 700, deliveredAt: iso(NOW - 1 * DAY) }),
    ],
    now: NOW,
  });
  assert.equal(summary.eligible, 1);
  assert.equal(summary.reclaimableBytes, 1000);
  assert.equal(summary.scanned, 3);
});

test("custom retention windows are honoured", () => {
  const { summary } = planRetention({
    deliveries: [delivery({ deliveredAt: iso(NOW - 3 * DAY) })],
    now: NOW,
    undownloadedDays: 2,
  });
  assert.equal(summary.eligible, 1);
});

test("the planner never reports deletion as enabled by itself", () => {
  const { summary } = planRetention({ deliveries: [delivery()], now: NOW });
  assert.equal(summary.deletionEnabled, false);
});