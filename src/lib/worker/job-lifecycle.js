// Terminal-state rules for the worker API, kept pure so they can be tested without a database.
//
// Two rules matter, and both were wrong before this module existed:
// 1. A finished job is final. cleanup, complete, progress and fail must never move a failed or
//    cancelled job to another status, and cleanup must never mark a failed job completed.
// 2. cleanup is idempotent. Repeating it releases the machine but must not increment the
//    machine's completed counter a second time.

const TERMINAL = ["completed", "failed", "cancelled"];

export function isTerminal(job) {
  return TERMINAL.includes(job?.status);
}

export function cleanupOutcome(job) {
  const status = job?.status;

  if (status === "cancelled") {
    return {
      status: "cancelled",
      changed: false,
      countsAsCompleted: false,
      message: "Cancelled by the operator; temporary files cleaned.",
    };
  }

  if (status === "failed") {
    return {
      status: "failed",
      changed: false,
      countsAsCompleted: false,
      message: "Failed job cleaned up; the job stays failed.",
    };
  }

  if (status === "completed") {
    return {
      status: "completed",
      changed: false,
      countsAsCompleted: false,
      alreadyCompleted: true,
      message: "Already cleaned up.",
    };
  }

  return {
    status: "completed",
    changed: true,
    countsAsCompleted: true,
    message: "Temporary files cleaned and verified.",
  };
}

export function completionRefusal(job) {
  const status = job?.status;
  if (status === "completed") return { alreadyCompleted: true };
  if (status === "failed" || status === "cancelled") return { error: "job_closed" };
  return null;
}

export function progressBlock(job) {
  const status = job?.status;
  if (status === "cancelled") return { cancelled: true };
  if (status === "failed" || status === "completed") return { closed: true };
  return null;
}

export function failBlock(job) {
  const status = job?.status;
  if (status === "completed") return { alreadyCompleted: true };
  if (status === "failed" || status === "cancelled") return { closed: true };
  return null;
}