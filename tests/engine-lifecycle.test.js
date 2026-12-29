// Contract and billing-safety scenarios, exercised against a simulated ledger built from the same
// pure rules the real reconciler uses (billingDecision, planHold, planSettle, planRelease, planRefund
// and the job-scoped idempotency keys). No database, no job, no production record is touched.

import test from "node:test";
import assert from "node:assert/strict";
import { CONTRACT_NAME, normalizeReport } from "../src/lib/engine/telemetry-contract.js";
import { reportDisposition, attemptBillingView } from "../src/lib/engine/attempts.js";
import { calculateEngineCost } from "../src/lib/engine/cost-breakdown.js";
import { jobPhase, reportedPercent } from "../src/lib/engine/job-phases.js";
import {
  chargedCredits,
  holdKey,
  netHeld,
  planHold,
  planRefund,
  planRelease,
  planSettle,
  refundKey,
  refundedCredits,
  releaseKey,
  settleKey,
} from "../src/lib/commerce/credits.js";
import { billingDecision } from "../src/lib/commerce/billing.js";

function createLedger(startingBalance = 10) {
  let account = { balance: startingBalance, reserved: 0, lifetime_spent: 0, lifetime_refunded: 0 };
  const rows = [];
  const keys = new Set();

  const post = (key, row) => {
    if (keys.has(key)) return { ok: true, duplicate: true };
    keys.add(key);
    rows.push(row);
    return { ok: true, duplicate: false };
  };

  return {
    account: () => account,
    rowsFor: (jobId) => rows.filter((row) => row.ref_id === jobId),
    hold(jobId, credits) {
      const plan = planHold(account, credits);
      if (!plan.ok) return { action: "hold", ok: false, reason: plan.reason };
      const posted = post(holdKey(jobId), { kind: "reserve", tokens: 0, reserved_delta: credits, ref_id: jobId });
      if (posted.duplicate) return { action: "hold", ok: true, duplicate: true };
      account = { ...account, reserved: plan.reserved };
      return { action: "hold", ok: true, duplicate: false };
    },
    settle(jobId, credits) {
      const plan = planSettle(account, credits);
      if (!plan.ok) return { action: "settle", ok: false, reason: plan.reason };
      const posted = post(settleKey(jobId), { kind: "spend", tokens: credits, reserved_delta: -credits, ref_id: jobId });
      if (posted.duplicate) return { action: "settle", ok: true, duplicate: true };
      account = { ...account, balance: plan.balance, reserved: plan.reserved, lifetime_spent: plan.spent };
      return { action: "settle", ok: true, duplicate: false };
    },
    release(jobId, credits) {
      const plan = planRelease(account, credits);
      if (!plan.ok) return { action: "release", ok: false, reason: plan.reason };
      const posted = post(releaseKey(jobId), { kind: "release", tokens: 0, reserved_delta: -credits, ref_id: jobId });
      if (posted.duplicate) return { action: "release", ok: true, duplicate: true };
      account = { ...account, reserved: plan.reserved };
      return { action: "release", ok: true, duplicate: false };
    },
    refund(jobId, credits) {
      const plan = planRefund(account, credits);
      if (!plan.ok) return { action: "refund", ok: false, reason: plan.reason };
      const posted = post(refundKey(jobId), { kind: "refund", tokens: credits, ref_id: jobId });
      if (posted.duplicate) return { action: "refund", ok: true, duplicate: true };
      account = {
        ...account,
        balance: plan.balance,
        lifetime_refunded: plan.refunded,
      };
      return { action: "refund", ok: true, duplicate: false };
    },
  };
}

// The same decision path reconcile.server.js follows, reduced to the pure rules.
function reconcile(ledger, job, held = 3) {
  const rows = ledger.rowsFor(job.id);
  const alreadyHeld = netHeld(rows);
  const decision = billingDecision({
    jobKind: job.kind,
    jobStatus: job.status,
    hasHold: alreadyHeld > 0,
    hasCharge: chargedCredits(rows) > 0,
    hasRefund: refundedCredits(rows) > 0,
  });
  if (decision.action === "hold") return ledger.hold(job.id, held);
  if (decision.action === "settle") return ledger.settle(job.id, Math.min(held, alreadyHeld));
  if (decision.action === "release") return ledger.release(job.id, alreadyHeld);
  if (decision.action === "refund") return ledger.refund(job.id, chargedCredits(rows));
  return { action: "none", ok: true, reason: decision.reason };
}

function telemetry(overrides = {}) {
  return normalizeReport({
    contract: CONTRACT_NAME,
    job_id: "job-1",
    project_id: "project-1",
    attempt_id: "attempt-1",
    engine_version: "engine-1.0",
    source: { duration_seconds: 300 },
    timing: { analysis_seconds: 30, render_seconds: 40 },
    resources: { gpu_seconds: 70, model_calls: 8 },
    output: { duration_seconds: 45 },
    outcome: "completed",
    ...overrides,
  });
}

test("a job is held once, settled once, and a repeated reconcile does nothing", () => {
  const ledger = createLedger(10);
  const job = { id: "job-1", kind: "ai_edit", status: "rendering" };

  assert.equal(reconcile(ledger, job).action, "hold");
  assert.equal(reconcile(ledger, job).action, "none");
  assert.equal(ledger.account().reserved, 3);

  const completed = { ...job, status: "completed" };
  const settled = reconcile(ledger, completed);
  assert.equal(settled.action, "settle");
  assert.equal(settled.duplicate, false);
  assert.equal(ledger.account().balance, 7);
  assert.equal(ledger.account().reserved, 0);

  const again = reconcile(ledger, completed);
  assert.equal(again.action, "none");
  assert.equal(again.reason, "already_charged");
  assert.equal(ledger.account().balance, 7);
});

test("retries and replayed telemetry cannot create a second settlement", () => {
  const ledger = createLedger(10);
  const job = { id: "job-1", kind: "ai_edit", status: "rendering" };
  reconcile(ledger, job);

  const first = telemetry({ attempt_id: "attempt-1" });
  const second = telemetry({ attempt_id: "attempt-2" });
  const replay = telemetry({ attempt_id: "attempt-2" });

  assert.equal(reportDisposition({ existing: null, incoming: first.report }).accept, true);
  assert.equal(reportDisposition({ existing: second.report, incoming: replay.report }).duplicate, true);

  const completed = { ...job, status: "completed" };
  reconcile(ledger, completed);
  reconcile(ledger, completed);
  reconcile(ledger, completed);

  const rows = ledger.rowsFor("job-1");
  assert.equal(rows.filter((row) => row.kind === "spend").length, 1);
  assert.equal(ledger.account().balance, 7);
  assert.equal(ledger.account().lifetime_spent, 3);
});

test("a failed job releases its hold and never charges", () => {
  const ledger = createLedger(10);
  const job = { id: "job-1", kind: "ai_edit", status: "rendering" };
  reconcile(ledger, job);
  const failed = { ...job, status: "failed" };

  assert.equal(reconcile(ledger, failed).action, "release");
  assert.equal(reconcile(ledger, failed).action, "none");
  assert.equal(ledger.account().balance, 10);
  assert.equal(ledger.account().reserved, 0);
});

test("a cancelled job follows the documented release policy", () => {
  const ledger = createLedger(10);
  const job = { id: "job-1", kind: "final_render", status: "queued" };
  reconcile(ledger, job);
  assert.equal(reconcile(ledger, { ...job, status: "cancelled" }).action, "release");
  assert.equal(ledger.account().balance, 10);
});

test("partial completion is never billed as a completed job", () => {
  const ledger = createLedger(10);
  const job = { id: "job-1", kind: "ai_edit", status: "rendering" };
  reconcile(ledger, job);

  const partial = telemetry({ outcome: "partial" });
  const cost = calculateEngineCost({
    model: { mode: "usage", per_gpu_minute: 6, minimum_credits: 1 },
    telemetry: partial.report,
    flatCredits: 1,
    heldCredits: 3,
  });
  assert.equal(cost.telemetry_complete, false);

  // The job itself never completed, so its hold is still held, and settling is not available.
  const view = attemptBillingView({
    attempt: partial.report,
    job: { status: "rendering" },
    ledger: { held: 3, charged: 0, refunded: 0 },
  });
  assert.equal(view.chargeable, false);
  assert.equal(reconcile(ledger, job).action, "none");

  assert.equal(reconcile(ledger, { ...job, status: "failed" }).action, "release");
  assert.equal(ledger.account().balance, 10);
});

test("a refund after a charge is posted once, however often it is attempted", () => {
  const ledger = createLedger(10);
  const job = { id: "job-1", kind: "ai_edit", status: "rendering" };
  reconcile(ledger, job);
  reconcile(ledger, { ...job, status: "completed" });
  assert.equal(ledger.account().balance, 7);

  const failed = { ...job, status: "failed" };
  assert.equal(reconcile(ledger, failed).action, "refund");
  assert.equal(reconcile(ledger, failed).action, "none");
  assert.equal(ledger.account().balance, 10);
  assert.equal(ledger.account().lifetime_refunded, 3);
});

test("ordinary work and diagnostics are never chargeable", () => {
  for (const kind of ["upload", "timeline_edit", "preview_review", "download", "diagnostic"]) {
    const decision = billingDecision({ jobKind: kind, jobStatus: "completed" });
    assert.equal(decision.action, "none");
    assert.equal(decision.reason, "free_operation");
  }
});

test("a failed attempt after an engine restart still releases rather than charges", () => {
  const ledger = createLedger(10);
  const job = { id: "job-1", kind: "ai_edit", status: "analysing" };
  reconcile(ledger, job);

  const first = telemetry({ attempt_id: "attempt-1", outcome: "failed" }).report;
  const restarted = telemetry({ attempt_id: "attempt-1", outcome: "failed", engine_version: "engine-1.1" }).report;
  assert.equal(reportDisposition({ existing: first, incoming: restarted }).accept, true);

  const view = attemptBillingView({
    attempt: restarted,
    job: { status: "failed" },
    ledger: { held: 3, charged: 0, refunded: 0 },
  });
  assert.equal(view.chargeable, false);
  assert.equal(reconcile(ledger, { ...job, status: "failed" }).action, "release");
  assert.equal(ledger.account().balance, 10);
});

test("a job that completed without a hold is reported, not charged", () => {
  const ledger = createLedger(0);
  const job = { id: "job-2", kind: "ai_edit", status: "completed" };
  assert.equal(reconcile(ledger, job).action, "none");
  assert.equal(ledger.account().balance, 0);

  const view = attemptBillingView({
    attempt: { outcome: "completed" },
    job,
    ledger: { held: 0, charged: 0, refunded: 0 },
  });
  assert.equal(view.state, "completed_without_charge");
});

test("customer phases follow the machine and never invent a percentage", () => {
  assert.equal(jobPhase({ status: "queued" }).id, "waiting");
  assert.equal(reportedPercent({ status: "queued", progress: 0 }), null);
  assert.equal(jobPhase({ status: "downloading", stage: "downloading" }).id, "uploading");
  assert.equal(jobPhase({ status: "analysing", stage: "transcribing" }).id, "analysing");
  assert.equal(jobPhase({ status: "analysing", stage: "understanding speakers" }).id, "understanding");
  assert.equal(jobPhase({ status: "analysing", stage: "planning the edit" }).id, "preparing_edit");
  assert.equal(jobPhase({ status: "rendering", stage: "rendering" }).id, "rendering");
  assert.equal(jobPhase({ status: "uploading", stage: "uploading" }).id, "quality_checking");
  assert.equal(jobPhase({ status: "completed" }).id, "ready");
  assert.equal(jobPhase({ status: "failed" }).id, "failed");
  assert.equal(jobPhase({ status: "cancelled" }).id, "cancelled");
  assert.equal(reportedPercent({ status: "rendering", progress: 42 }), 42);
  assert.equal(reportedPercent({ status: "rendering", progress: 0 }), null);
  assert.equal(reportedPercent({ status: "rendering" }), null);
});