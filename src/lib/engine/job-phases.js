// How a processing job reads to a customer, in phases, without inventing a percentage.
//
// The worker reports a status and a stage. Those two are the only inputs: a phase is "current" only
// when the machine actually reached it, and a percentage is shown only when the machine reported one.

export const PHASES = [
  "uploading",
  "waiting",
  "analysing",
  "understanding",
  "preparing_edit",
  "rendering",
  "quality_checking",
  "ready",
  "failed",
  "cancelled",
];

const LABEL_KEYS = {
  uploading: "phase.uploading",
  waiting: "phase.waiting",
  analysing: "phase.analysing",
  understanding: "phase.understanding",
  preparing_edit: "phase.preparing",
  rendering: "phase.rendering",
  quality_checking: "phase.quality",
  ready: "phase.ready",
  failed: "phase.failed",
  cancelled: "phase.cancelled",
};

export const PHASE_LABEL_KEYS = LABEL_KEYS;

// Ordered phases shown as a checklist while work is in progress.
export const PROGRESS_PHASES = [
  "uploading",
  "waiting",
  "analysing",
  "understanding",
  "preparing_edit",
  "rendering",
  "quality_checking",
  "ready",
];

const STAGE_MAP = [
  { match: ["download", "source", "fetch"], phase: "uploading" },
  { match: ["transcri", "audio", "whisper"], phase: "analysing" },
  { match: ["vision", "scene", "frame"], phase: "analysing" },
  { match: ["analys", "analysis"], phase: "analysing" },
  { match: ["understand", "speaker", "semantic"], phase: "understanding" },
  { match: ["plan", "editorial", "select", "brief"], phase: "preparing_edit" },
  { match: ["edl", "build", "effects", "caption"], phase: "preparing_edit" },
  { match: ["render", "encode"], phase: "rendering" },
  { match: ["upload", "deliver"], phase: "quality_checking" },
  { match: ["clean", "verify", "quality"], phase: "quality_checking" },
];

function phaseFromStage(stage) {
  const text = String(stage || "").toLowerCase();
  if (!text) return null;
  for (const entry of STAGE_MAP) {
    if (entry.match.some((needle) => text.includes(needle))) return entry.phase;
  }
  return null;
}

export function jobPhase(job) {
  if (!job) return { id: "waiting", key: LABEL_KEYS.waiting, index: 1 };

  if (job.status === "failed") return { id: "failed", key: LABEL_KEYS.failed, index: -1 };
  if (job.status === "cancelled") return { id: "cancelled", key: LABEL_KEYS.cancelled, index: -1 };
  if (job.status === "completed") return { id: "ready", key: LABEL_KEYS.ready, index: PROGRESS_PHASES.length };

  const fromStage = phaseFromStage(job.stage);
  if (fromStage) {
    return { id: fromStage, key: LABEL_KEYS[fromStage], index: PROGRESS_PHASES.indexOf(fromStage) };
  }

  const byStatus = {
    queued: "waiting",
    downloading: "uploading",
    analysing: "analysing",
    rendering: "rendering",
    uploading: "quality_checking",
    cleaning: "quality_checking",
  };
  const id = byStatus[job.status] ?? "waiting";
  return { id, key: LABEL_KEYS[id], index: PROGRESS_PHASES.indexOf(id) };
}

// A percentage is only ever the machine's own number. A queued job has none, so it has none here.
export function reportedPercent(job) {
  const value = Number(job?.progress);
  if (!Number.isFinite(value) || value <= 0) return null;
  if (job?.status === "queued") return null;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function phaseIndex(job) {
  return jobPhase(job).index;
}