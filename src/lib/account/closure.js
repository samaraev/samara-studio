// Account closure rules, kept pure so the guard can be tested without a database.
//
// Closing an account erases the customer's footage, projects and notifications and closes the
// account record. Financial records (credit ledger, paid orders) are kept: they are the accounting
// record and they stay readable only to the workspace owner.

export const ACTIVE_JOB_STATUSES = [
  "queued",
  "downloading",
  "analysing",
  "rendering",
  "uploading",
  "cleaning",
];

// Typed by the customer, so a stray click cannot close an account.
export const CLOSURE_CONFIRMATION = "DELETE";

export function normaliseConfirmation(value) {
  return String(value ?? "")
    .trim()
    .toUpperCase();
}

export function confirmsClosure(value) {
  return normaliseConfirmation(value) === CLOSURE_CONFIRMATION;
}

// Reasons the account cannot be closed yet. An empty list means it can.
export function closureBlockers({ jobs = [] } = {}) {
  const active = (Array.isArray(jobs) ? jobs : []).filter((job) =>
    ACTIVE_JOB_STATUSES.includes(job?.status),
  );
  return active.length ? ["job_running"] : [];
}

export function closureSummary({ projects = 0, media = 0 } = {}) {
  return {
    projects: Number.isFinite(Number(projects)) ? Number(projects) : 0,
    media: Number.isFinite(Number(media)) ? Number(media) : 0,
  };
}