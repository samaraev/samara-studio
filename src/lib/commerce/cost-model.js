// The credit cost model. Two modes:
//
//   flat  - one chargeable operation costs `flat_credits`. Predictable, and what the product uses
//           today. It is a price, not a measurement.
//   usage - credits are derived from the workload the engine reports. Nothing in this file claims a
//           measured cost unless every required usage field is present and the job actually
//           completed; otherwise the result is labelled an estimate.
//
// The local engine will eventually report: source duration, analysis workload, model usage, GPU
// time, rendering workload, output duration and completion status. The shape below matches that.

export const USAGE_FIELDS = [
  "source_duration_seconds",
  "analysis_seconds",
  "model_calls",
  "gpu_seconds",
  "render_seconds",
  "output_duration_seconds",
];

export const REQUIRED_FOR_MEASURED = [
  "source_duration_seconds",
  "gpu_seconds",
  "render_seconds",
  "output_duration_seconds",
  "model_calls",
];

export const DEFAULT_COST_MODEL = {
  mode: "flat",
  flat_credits: 1,
  per_source_minute: 0,
  per_analysis_minute: 0,
  per_transcription_minute: 0,
  per_vision_minute: 0,
  per_editorial_minute: 0,
  per_gpu_minute: 0,
  per_render_minute: 0,
  per_output_minute: 0,
  per_model_call: 0,
  // Output characteristics: a multiplier on the workload total, not a separate price. 1 means the
  // output shape is not priced, which is the current behaviour.
  output_multiplier: 1,
  minimum_credits: 1,
  rounding: "ceil",
};

const UNITS = [
  { unit: "source_minute", field: "source_duration_seconds", rate: "per_source_minute", divisor: 60 },
  { unit: "analysis_minute", field: "analysis_seconds", rate: "per_analysis_minute", divisor: 60 },
  { unit: "transcription_minute", field: "transcription_seconds", rate: "per_transcription_minute", divisor: 60 },
  { unit: "vision_minute", field: "vision_seconds", rate: "per_vision_minute", divisor: 60 },
  { unit: "editorial_minute", field: "editorial_seconds", rate: "per_editorial_minute", divisor: 60 },
  { unit: "gpu_minute", field: "gpu_seconds", rate: "per_gpu_minute", divisor: 60 },
  { unit: "render_minute", field: "render_seconds", rate: "per_render_minute", divisor: 60 },
  { unit: "output_minute", field: "output_duration_seconds", rate: "per_output_minute", divisor: 60 },
  { unit: "model_call", field: "model_calls", rate: "per_model_call", divisor: 1 },
];

export function readCostModel(settings = {}) {
  const raw = settings?.cost_model && typeof settings.cost_model === "object" ? settings.cost_model : {};
  const merged = { ...DEFAULT_COST_MODEL, ...raw };
  if (merged.mode !== "usage") merged.mode = "flat";
  if (merged.rounding !== "round") merged.rounding = "ceil";
  return merged;
}

function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function usageCompleteness(usage = {}) {
  const source = usage && typeof usage === "object" ? usage : {};
  const present = USAGE_FIELDS.filter((field) => source[field] !== undefined && source[field] !== null);
  const missing = REQUIRED_FOR_MEASURED.filter(
    (field) => source[field] === undefined || source[field] === null,
  );
  return { present, missing, complete: missing.length === 0 && source.completed === true };
}

function roundUp(value, rounding) {
  if (rounding === "round") return Math.round(value);
  return Math.ceil(value);
}

export function estimateCredits({ usage, model, flatCredits } = {}) {
  const config = { ...DEFAULT_COST_MODEL, ...(model ?? {}) };
  const flat = Math.max(0, Math.trunc(Number(flatCredits ?? config.flat_credits ?? 0)));

  if (config.mode !== "usage") {
    const credits = flat || Math.max(0, Math.trunc(Number(config.flat_credits ?? 0)));
    return {
      credits,
      basis: "flat",
      breakdown: [{ unit: "operation", quantity: 1, rate: credits, credits }],
      multiplier: 1,
      missing: [],
      note: "A fixed price per operation. Not a measurement of workload.",
    };
  }

  const source = usage && typeof usage === "object" ? usage : {};
  const completeness = usageCompleteness(source);
  const breakdown = [];
  let raw = 0;

  for (const unit of UNITS) {
    const quantity = number(source[unit.field]) / unit.divisor;
    const rate = number(config[unit.rate]);
    if (!quantity || !rate) continue;
    const credits = quantity * rate;
    raw += credits;
    breakdown.push({
      unit: unit.unit,
      quantity: Math.round(quantity * 100) / 100,
      rate,
      credits: Math.round(credits * 100) / 100,
    });
  }

  const multiplier = Number(config.output_multiplier);
  const applied = Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1;
  const minimum = Math.max(0, Math.trunc(Number(config.minimum_credits ?? 0)));
  const credits = Math.max(minimum, roundUp(raw * applied, config.rounding));

  return {
    credits,
    basis: completeness.complete ? "measured" : "estimated",
    breakdown,
    multiplier: applied,
    missing: completeness.missing,
    note: completeness.complete
      ? "Derived from the workload the engine reported for a completed job."
      : "An estimate from partial usage. Not a measured cost.",
  };
}

// What a job is worth at settlement time. The hold stays authoritative unless the engine reported
// complete usage, so a customer is never charged more than was reserved without a record.
export function settlementCredits({ model, usage, flatCredits, heldCredits = 0 } = {}) {
  const estimate = estimateCredits({ usage, model, flatCredits });
  if (estimate.basis === "measured") return { credits: estimate.credits, basis: "measured", estimate };
  const held = Math.max(0, Math.trunc(Number(heldCredits ?? 0)));
  if (held > 0) return { credits: held, basis: "reserved", estimate };
  return { credits: estimate.credits, basis: estimate.basis, estimate };
}

// The hold placed when a job starts. Deterministic on purpose: the customer is never asked to cover
// an estimate that could grow while the job runs.
export function holdCredits({ model, flatCredits } = {}) {
  const config = { ...DEFAULT_COST_MODEL, ...(model ?? {}) };
  if (config.mode === "usage") {
    return Math.max(0, Math.trunc(Number(config.minimum_credits ?? 0)));
  }
  return Math.max(0, Math.trunc(Number(flatCredits ?? config.flat_credits ?? 0)));
}