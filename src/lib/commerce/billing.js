// Which operations cost credits and which never do, and what the billing event is.
//
// The rule the product promises: only AI processing consumes credits. Creating a project, uploading,
// editing the timeline in the browser, opening a preview, restoring a version, downloading a
// finished video and the retention of a delivery are all free, and there is no code path that
// charges for them.

export const CHARGEABLE_OPERATIONS = ["ai_edit", "final_render", "rerender"];

export const FREE_OPERATIONS = [
  "project_create",
  "project_update",
  "upload",
  "source_validation",
  "timeline_edit",
  "editor_save",
  "version_restore",
  "preview_review",
  "download",
  "delivery_retention",
  "diagnostic",
  "job_cancel",
];

// Credits are taken at exactly one moment: the job reports completed processing.
export const BILLING_EVENT = "processing_completed";

export const ACTIVE_JOB_STATUSES = [
  "queued",
  "downloading",
  "analysing",
  "rendering",
  "uploading",
  "cleaning",
];

export function operationClass(kind) {
  if (CHARGEABLE_OPERATIONS.includes(kind)) return "chargeable";
  if (FREE_OPERATIONS.includes(kind)) return "free";
  return "unknown";
}

export function isChargeable(kind) {
  return operationClass(kind) === "chargeable";
}

export function isFree(kind) {
  return operationClass(kind) === "free";
}

// The single decision function used by the reconciler. It takes the job's own state plus what its
// ledger rows already say, so running it twice can never hold, settle, release or refund twice.
export function billingDecision({
  jobKind,
  jobStatus,
  hasHold = false,
  hasCharge = false,
  hasRefund = false,
  policy = {},
} = {}) {
  if (!isChargeable(jobKind)) return { action: "none", reason: "free_operation" };

  if (ACTIVE_JOB_STATUSES.includes(jobStatus)) {
    return hasHold
      ? { action: "none", reason: "hold_active" }
      : { action: "hold", reason: "job_started" };
  }

  if (jobStatus === "completed") {
    if (hasCharge) return { action: "none", reason: "already_charged" };
    return hasHold
      ? { action: "settle", reason: BILLING_EVENT }
      : { action: "none", reason: "no_hold" };
  }

  if (jobStatus === "failed") {
    if (hasCharge) {
      if (hasRefund) return { action: "none", reason: "already_refunded" };
      if (policy.refundFailed === false) return { action: "none", reason: "refund_disabled" };
      return { action: "refund", reason: "processing_failed" };
    }
    return hasHold
      ? { action: "release", reason: "processing_failed" }
      : { action: "none", reason: "nothing_held" };
  }

  if (jobStatus === "cancelled") {
    if (hasCharge) {
      if (hasRefund) return { action: "none", reason: "already_refunded" };
      if (policy.refundCancelled === false) return { action: "none", reason: "refund_disabled" };
      return { action: "refund", reason: "job_cancelled" };
    }
    return hasHold
      ? { action: "release", reason: "job_cancelled" }
      : { action: "none", reason: "nothing_held" };
  }

  return { action: "none", reason: "unknown_state" };
}

// A job that stopped part way is never charged as if it had finished: it ends failed, so the hold is
// released. If the engine later reports partial usage, an operator posts an explicit adjustment,
// which is recorded in the audit log rather than guessed at.
export function partialPolicy() {
  return {
    charged: false,
    reason: "A job that produced no delivery is not charged.",
    settlement: "A completed job settles only on a verified final output; a partial, interrupted or unverified outcome releases the hold instead.",
    followUp: "An operator may post an adjustment for partial usage once the engine reports it.",
  };
}