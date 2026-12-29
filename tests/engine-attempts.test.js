import test from "node:test";
import assert from "node:assert/strict";
import { CONTRACT_NAME, normalizeReport } from "../src/lib/engine/telemetry-contract.js";
import {
  attemptBillingView,
  attemptKey,
  engineRestart,
  isTerminalOutcome,
  reportDisposition,
  retryChain,
  storableTelemetry,
} from "../src/lib/engine/attempts.js";

function report(overrides = {}) {
  return normalizeReport({
    contract: CONTRACT_NAME,
    job_id: "job-1",
    project_id: "project-1",
    attempt_id: "attempt-1",
    engine_version: "engine-1.0",
    started_at: "2026-12-29T10:00:00.000Z",
    completed_at: "2026-12-29T10:02:00.000Z",
    source: { duration_seconds: 300 },
    timing: { analysis_seconds: 30, render_seconds: 40 },
    resources: { gpu_seconds: 70, model_calls: 8 },
    output: { duration_seconds: 45 },
    outcome: "completed",
    ...overrides,
  }).report;
}

test("the first report for an attempt is accepted", () => {
  const incoming = report();
  const disposition = reportDisposition({ existing: null, incoming });
  assert.equal(disposition.accept, true);
  assert.equal(disposition.isNew, true);
});

test("a replayed report is recognised as a duplicate and ignored", () => {
  const existing = report();
  const incoming = report();
  const disposition = reportDisposition({ existing, incoming });
  assert.equal(disposition.accept, false);
  assert.equal(disposition.duplicate, true);
  assert.equal(disposition.status, "duplicate");
});

test("an older report arriving late cannot overwrite a newer one", () => {
  const existing = report({ completed_at: "2026-12-29T10:05:00.000Z" });
  const incoming = report({
    completed_at: "2026-12-29T10:01:00.000Z",
    timing: { analysis_seconds: 31, render_seconds: 40 },
  });
  const disposition = reportDisposition({ existing, incoming });
  assert.equal(disposition.accept, false);
  assert.equal(disposition.stale, true);
});

test("a stored terminal outcome cannot be rewritten for the same attempt", () => {
  const existing = report({ outcome: "completed" });
  const incoming = report({ outcome: "failed", completed_at: "2026-12-29T10:06:00.000Z" });
  const disposition = reportDisposition({ existing, incoming });
  assert.equal(disposition.accept, false);
  assert.equal(disposition.reason, "attempt_outcome_locked");
});

test("a richer report of the same outcome supersedes the stored one", () => {
  const existing = report({ resources: { gpu_seconds: 70 } });
  const incoming = report({
    completed_at: "2026-12-29T10:03:00.000Z",
    resources: { gpu_seconds: 70, peak_vram_mb: 9000, model_calls: 8 },
  });
  const disposition = reportDisposition({ existing, incoming });
  assert.equal(disposition.accept, true);
  assert.equal(disposition.supersedes, true);
});

test("an unsupported contract is refused before anything is stored", () => {
  const incoming = report();
  const disposition = reportDisposition({
    existing: null,
    incoming,
    contract: { ok: false, version: 99 },
  });
  assert.equal(disposition.accept, false);
  assert.equal(disposition.reason, "unsupported_contract_version");
});

test("identifiers are required for every disposition", () => {
  const incoming = { ...report(), job_id: "" };
  const disposition = reportDisposition({ existing: null, incoming });
  assert.equal(disposition.accept, false);
  assert.equal(disposition.reason, "invalid_identifier");
  assert.equal(attemptKey({ jobId: "job-1", attemptId: "attempt-1" }), "job-1::attempt-1");
});

test("an engine restart inside one attempt is detected, not billed again", () => {
  const existing = report({ engine_version: "engine-1.0" });
  const incoming = report({ engine_version: "engine-1.1" });
  assert.equal(engineRestart({ existing, incoming }).restart, true);
  assert.equal(engineRestart({ existing, incoming }).reason, "engine_version_changed");
  assert.equal(engineRestart({ existing: null, incoming }).restart, false);
});

test("a restart with a new attempt id is a new attempt, not a restart", () => {
  const existing = report({ attempt_id: "attempt-1" });
  const incoming = report({ attempt_id: "attempt-2", started_at: "2026-12-29T10:10:00.000Z" });
  assert.equal(engineRestart({ existing, incoming }).restart, false);
  const disposition = reportDisposition({ existing, incoming });
  assert.equal(disposition.accept, true);
});

test("retry numbering follows the reports and their order", () => {
  const chain = retryChain([
    { attempt_id: "a2", started_at: "2026-12-29T10:10:00.000Z", outcome: "completed" },
    { attempt_id: "a1", started_at: "2026-12-29T10:00:00.000Z", outcome: "failed" },
  ]);
  assert.deepEqual(chain.map((entry) => entry.attempt_id), ["a1", "a2"]);
  assert.deepEqual(chain.map((entry) => entry.attempt_number), [1, 2]);
});

test("only a completed attempt with a verified final output is chargeable", () => {
  const completed = attemptBillingView({
    attempt: {
      outcome: "completed",
      fields: { output_duration_seconds: { value: 42, kind: "measured" } },
    },
    job: { status: "completed" },
    ledger: { held: 3, charged: 0, refunded: 0 },
  });
  assert.equal(completed.chargeable, true);
  assert.equal(completed.output_disposition, "complete");
  assert.equal(completed.state, "held");

  // A completion that carries no finished output is not a delivery, so it cannot settle.
  const unverified = attemptBillingView({
    attempt: { outcome: "completed" },
    job: { status: "completed" },
    ledger: { held: 3, charged: 0, refunded: 0 },
  });
  assert.equal(unverified.chargeable, false);
  assert.equal(unverified.output_disposition, "unverified");
  assert.equal(unverified.state, "held");

  const failed = attemptBillingView({
    attempt: { outcome: "failed" },
    job: { status: "failed" },
    ledger: { held: 0, charged: 0, refunded: 0 },
  });
  assert.equal(failed.chargeable, false);
  assert.equal(failed.state, "released");

  const partial = attemptBillingView({
    attempt: { outcome: "partial" },
    job: { status: "rendering" },
    ledger: { held: 3, charged: 0, refunded: 0 },
  });
  assert.equal(partial.chargeable, false);
  assert.equal(partial.partial, true);
  assert.match(partial.note, /never billed as a completed job/i);
});

test("a settled job stays settled however many attempts report", () => {
  const view = attemptBillingView({
    attempt: { outcome: "completed" },
    job: { status: "completed" },
    ledger: { held: 0, charged: 3, refunded: 0 },
  });
  assert.equal(view.state, "settled");
  assert.equal(view.charged, 3);

  const refunded = attemptBillingView({
    attempt: { outcome: "failed" },
    job: { status: "failed" },
    ledger: { held: 0, charged: 3, refunded: 3 },
  });
  assert.equal(refunded.state, "settled_then_refunded");
});

test("cancelled attempts are released, never charged", () => {
  const view = attemptBillingView({
    attempt: { outcome: "cancelled" },
    job: { status: "cancelled" },
    ledger: { held: 0, charged: 0, refunded: 0 },
  });
  assert.equal(view.chargeable, false);
  assert.equal(isTerminalOutcome("cancelled"), true);
});

test("stored telemetry stays bounded and keeps its kinds", () => {
  const incoming = report({ models: Array.from({ length: 20 }, (_, index) => ({ name: `m${index}` })) });
  const stored = storableTelemetry(incoming);
  assert.equal(stored.models.value.length, 12);
  assert.equal(stored.job_id.kind, "measured");
  assert.equal(stored.peak_vram_mb.kind, "unavailable");
  assert.equal(stored.peak_vram_mb.value, null);
});