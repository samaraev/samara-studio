// The twelve contract stages, derived from stored records only.
// Rendering completion is never treated as delivery: a file has to be uploaded and verified.

export const STAGES = [
  "source_uploaded",
  "analysis_started",
  "understanding_complete",
  "proposal_generated",
  "review_required",
  "revision_requested",
  "approved",
  "rendering",
  "rendering_completed",
  "output_uploaded",
  "output_verified",
  "delivery_available",
];

const ACTIVE = ["queued", "downloading", "analysing", "rendering", "uploading", "cleaning"];

export function projectStage({ project, proposals = [], jobs = [], revisions = [] } = {}) {
  if (!project) return null;
  const completedJob = jobs.find(
    (job) => job.status === "completed" && (job.result_uri || job.output_key),
  );
  if (project.preview_uri && completedJob) return "delivery_available";

  const latest = proposals.reduce(
    (best, item) => (!best || (Number(item.version) || 0) > (Number(best.version) || 0) ? item : best),
    null,
  );
  const latestJob = jobs[0];
  const activeJob = jobs.find((job) => ACTIVE.includes(job.status));

  if (activeJob?.status === "uploading") return "output_uploaded";
  if (activeJob?.status === "cleaning") return "output_verified";
  if (activeJob?.status === "rendering") return "rendering";
  if (activeJob?.status === "analysing") return "analysis_started";
  // A finished render with no uploaded result is exactly that: rendered, not delivered.
  if (latestJob?.status === "completed" && !(latestJob.result_uri || latestJob.output_key)) {
    return "rendering_completed";
  }

  if (latest) {
    if (latest.status === "approved") return "approved";
    const pendingRevision = revisions.some(
      (revision) =>
        revision.proposal_id === latest.id && ["submitted", "in_progress"].includes(revision.status),
    );
    if (pendingRevision) return "revision_requested";
    if (latest.status === "awaiting_review") return "review_required";
    return "proposal_generated";
  }

  if (latestJob?.status === "completed") return "rendering_completed";
  return "source_uploaded";
}

export function stageIndex(stage) {
  const index = STAGES.indexOf(stage);
  return index < 0 ? 0 : index;
}