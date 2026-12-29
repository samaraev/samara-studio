// The cost of one processing attempt, derived from engine telemetry, with the arithmetic kept so an
// operator can see exactly how a figure was reached.
//
// Rules of this module:
//   - Flat mode stays the default and stays a price, never a measurement.
//   - A usage figure is called `measured` only when the engine reported every required value and the
//     attempt completed. Anything less is `estimated`.
//   - What would actually be taken from the customer is the reservation, never more than was held.
//   - Every input and every rule that fired is returned with the result, so the figure is auditable.

import { estimateCredits, readCostModel } from "../commerce/cost-model.js";
import { KINDS, usageForCosting } from "./telemetry-contract.js";

const RATE_LABELS = {
  per_source_minute: "source duration",
  per_analysis_minute: "analysis workload",
  per_transcription_minute: "transcription workload",
  per_vision_minute: "vision workload",
  per_editorial_minute: "editorial workload",
  per_gpu_minute: "GPU workload",
  per_render_minute: "rendering workload",
  per_output_minute: "output duration",
  per_model_call: "model usage",
};

export const BASIS_LABELS = {
  flat: "A fixed price per operation. Not a measurement of workload.",
  measured: "Derived from the workload the engine reported for a completed attempt.",
  estimated: "An estimate from incomplete telemetry. Not a measured cost.",
  reserved: "The amount held when the job started. Telemetry is not complete enough to price it.",
  none: "No charge is configured.",
};

function measuredInputs(report) {
  const inputs = {};
  for (const [key, value] of Object.entries(report?.values ?? {})) {
    if (typeof value !== "number") continue;
    inputs[key] = { value, kind: report?.kinds?.[key] ?? KINDS.measured };
  }
  return inputs;
}

function activeRules(config) {
  const rules = [];
  for (const [key, label] of Object.entries(RATE_LABELS)) {
    const rate = Number(config[key]);
    if (Number.isFinite(rate) && rate > 0) rules.push({ key, label, rate });
  }
  const multiplier = Number(config.output_multiplier);
  if (Number.isFinite(multiplier) && multiplier !== 1) {
    rules.push({ key: "output_multiplier", label: "output characteristics", rate: multiplier });
  }
  return rules;
}

// `heldCredits` is what the customer's account actually has reserved for this job. It is the ceiling.
export function calculateEngineCost({ model, telemetry, flatCredits = 0, heldCredits = 0 } = {}) {
  const config = readCostModel({ cost_model: model });
  const usage = usageForCosting(telemetry);
  const estimate = estimateCredits({ usage, model: config, flatCredits });

  let basis = estimate.basis;
  if (config.mode !== "usage") basis = "flat";
  else if (estimate.basis !== "measured") basis = heldCredits > 0 ? "reserved" : "estimated";

  const held = Math.max(0, Math.trunc(Number(heldCredits ?? 0)));
  // A charge can only take what the job actually reserved, exactly as reconciliation does.
  const billable = Math.min(estimate.credits, held);

  return {
    mode: config.mode,
    basis,
    label: BASIS_LABELS[basis] ?? BASIS_LABELS.estimated,
    credits: estimate.credits,
    held,
    wouldTake: Math.max(0, Math.trunc(Number(billable ?? 0))),
    multiplier: estimate.multiplier ?? 1,
    breakdown: estimate.breakdown ?? [],
    rules: activeRules(config),
    missing: estimate.missing ?? [],
    inputs: measuredInputs(telemetry),
    telemetry_complete: telemetry?.completeness?.costComplete === true,
    outcome: telemetry?.outcome ?? null,
    contract: telemetry?.contract ?? null,
  };
}

// A compact, bounded snapshot for the attempt record. The full breakdown is kept because that is
// what makes a future charge explainable, but nothing unbounded is stored.
export function costSnapshot(cost) {
  if (!cost) return null;
  return {
    mode: cost.mode,
    basis: cost.basis,
    label: cost.label,
    credits: cost.credits,
    held: cost.held,
    wouldTake: cost.wouldTake,
    multiplier: cost.multiplier,
    breakdown: (cost.breakdown ?? []).slice(0, 12).map((row) => ({
      unit: row.unit,
      quantity: row.quantity,
      rate: row.rate,
      credits: row.credits,
    })),
    rules: (cost.rules ?? []).slice(0, 12),
    missing: (cost.missing ?? []).slice(0, 12),
    telemetry_complete: cost.telemetry_complete === true,
  };
}

export function describeCompleteness(completeness) {
  if (!completeness) return { label: "absent", detail: "No telemetry was reported." };
  const { measured = 0, fields = 0, estimated = 0, unavailable = 0, costMissing = [] } = completeness;
  if (!measured && !estimated) {
    return { label: "absent", detail: "The engine reported no usable measurements." };
  }
  if (costMissing.length) {
    return {
      label: "partial",
      detail: `${measured} of ${fields} fields measured; ${costMissing.length} needed for a measured cost are missing.`,
    };
  }
  return { label: "complete", detail: `${measured} of ${fields} fields measured.` };
}