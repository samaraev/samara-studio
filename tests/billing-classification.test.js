import test from "node:test";
import assert from "node:assert/strict";
import {
  ACTIVE_JOB_STATUSES,
  BILLING_EVENT,
  billingDecision,
  isChargeable,
  isFree,
  operationClass,
  partialPolicy,
} from "../src/lib/commerce/billing.js";

test("only AI processing is chargeable", () => {
  assert.equal(isChargeable("ai_edit"), true);
  assert.equal(isChargeable("final_render"), true);
  assert.equal(isChargeable("rerender"), true);
  assert.equal(isChargeable("timeline_edit"), false);
  assert.equal(isChargeable("download"), false);
});

test("ordinary editing, review and download are free", () => {
  for (const kind of ["timeline_edit", "editor_save", "preview_review", "download", "upload", "version_restore"]) {
    assert.equal(isFree(kind), true, kind);
  }
});

test("an unknown operation is classified as unknown, never as chargeable", () => {
  assert.equal(operationClass("something_new"), "unknown");
  assert.equal(isChargeable("something_new"), false);
});

test("a job that starts takes a hold", () => {
  const decision = billingDecision({ jobKind: "ai_edit", jobStatus: "queued", hasHold: false });
  assert.deepEqual(decision, { action: "hold", reason: "job_started" });
});

test("a running job with a hold takes nothing further", () => {
  const decision = billingDecision({ jobKind: "ai_edit", jobStatus: "rendering", hasHold: true });
  assert.deepEqual(decision, { action: "none", reason: "hold_active" });
});

test("every active status is treated the same way", () => {
  for (const status of ACTIVE_JOB_STATUSES) {
    assert.equal(billingDecision({ jobKind: "ai_edit", jobStatus: status }).action, "hold", status);
  }
});

test("completion is the billing event", () => {
  const decision = billingDecision({ jobKind: "ai_edit", jobStatus: "completed", hasHold: true });
  assert.deepEqual(decision, { action: "settle", reason: BILLING_EVENT });
});

test("a completed job is never charged twice", () => {
  const decision = billingDecision({
    jobKind: "ai_edit",
    jobStatus: "completed",
    hasHold: true,
    hasCharge: true,
  });
  assert.deepEqual(decision, { action: "none", reason: "already_charged" });
});

test("a completed job without a hold is not charged retroactively", () => {
  assert.equal(billingDecision({ jobKind: "ai_edit", jobStatus: "completed", hasHold: false }).action, "none");
});

test("a failed job releases its hold", () => {
  const decision = billingDecision({ jobKind: "ai_edit", jobStatus: "failed", hasHold: true });
  assert.deepEqual(decision, { action: "release", reason: "processing_failed" });
});

test("a failed job that was already charged is refunded once", () => {
  const decision = billingDecision({
    jobKind: "ai_edit",
    jobStatus: "failed",
    hasCharge: true,
    hasRefund: false,
  });
  assert.deepEqual(decision, { action: "refund", reason: "processing_failed" });

  const again = billingDecision({
    jobKind: "ai_edit",
    jobStatus: "failed",
    hasCharge: true,
    hasRefund: true,
  });
  assert.deepEqual(again, { action: "none", reason: "already_refunded" });
});

test("refunds can be switched off by policy", () => {
  const decision = billingDecision({
    jobKind: "ai_edit",
    jobStatus: "failed",
    hasCharge: true,
    policy: { refundFailed: false },
  });
  assert.deepEqual(decision, { action: "none", reason: "refund_disabled" });
});

test("a cancelled job releases its hold", () => {
  const decision = billingDecision({ jobKind: "ai_edit", jobStatus: "cancelled", hasHold: true });
  assert.deepEqual(decision, { action: "release", reason: "job_cancelled" });
});

test("a free operation is never charged in any state", () => {
  for (const status of ["queued", "rendering", "completed", "failed", "cancelled"]) {
    const decision = billingDecision({ jobKind: "diagnostic", jobStatus: status, hasHold: false });
    assert.deepEqual(decision, { action: "none", reason: "free_operation" }, status);
  }
});

test("an unknown status changes nothing", () => {
  assert.equal(billingDecision({ jobKind: "ai_edit", jobStatus: "mystery" }).action, "none");
});

test("a partially completed job is not charged as if it finished", () => {
  const policy = partialPolicy();
  assert.equal(policy.charged, false);
  assert.match(policy.reason, /not charged/);
});