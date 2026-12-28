// Claim selection for the worker API, kept pure so it can be tested without the database.
//
// Two rules must agree: the filter sent to the database (claimFilter) and the selection
// applied to whatever comes back (selectClaimCandidate). Both take the same job_kind, so a
// kind-restricted claim can never be handed a job of another kind.

export const JOB_KINDS = ["ai_edit", "final_render", "diagnostic"];

// Absent or blank means "any kind". An unknown value is reported as an error rather than
// silently matching nothing.
export function normalizeJobKind(value) {
  if (value === undefined || value === null) return { kind: null };
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return { kind: null };
  if (!JOB_KINDS.includes(raw)) return { kind: null, error: raw };
  return { kind: raw };
}

export function claimFilter(jobKind) {
  return {
    status: "queued",
    engine: "production",
    ...(jobKind ? { kind: jobKind } : {}),
  };
}

const priorityOf = (job) => (Number.isFinite(Number(job?.priority)) ? Number(job.priority) : 0);
const createdOf = (job) => {
  const time = new Date(job?.created_date ?? 0).getTime();
  return Number.isFinite(time) ? time : 0;
};

// Priority descending, then oldest first inside the same priority.
export function selectClaimCandidate(jobs, jobKind = null) {
  const list = Array.isArray(jobs) ? jobs : [];
  return (
    list
      .filter((job) => job && job.status === "queued" && job.engine === "production")
      .filter((job) => (jobKind ? job.kind === jobKind : true))
      .sort((a, b) => priorityOf(b) - priorityOf(a) || createdOf(a) - createdOf(b))[0] ?? null
  );
}