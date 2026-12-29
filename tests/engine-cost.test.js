import test from "node:test";
import assert from "node:assert/strict";
import { CONTRACT_NAME, normalizeReport } from "../src/lib/engine/telemetry-contract.js";
import { calculateEngineCost, costSnapshot, describeCompleteness } from "../src/lib/engine/cost-breakdown.js";

const USAGE_MODEL = {
  mode: "usage",
  per_source_minute: 2,
  per_analysis_minute: 1,
  per_gpu_minute: 6,
  per_render_minute: 4,
  per_output_minute: 1,
  per_model_call: 0.5,
  minimum_credits: 1,
  rounding: "ceil",
};

function telemetry(overrides = {}) {
  return normalizeReport({
    contract: CONTRACT_NAME,
    job_id: "job-1",
    attempt_id: "attempt-1",
    engine_version: "engine-1.0",
    source: { duration_seconds: 120 },
    timing: { analysis_seconds: 60, render_seconds: 60 },
    resources: { gpu_seconds: 60, model_calls: 4 },
    output: { duration_seconds: 30 },
    outcome: "completed",
    ...overrides,
  }).report;
}

test("flat pricing is the default and is labelled a price, not a measurement", () => {
  const cost = calculateEngineCost({
    model: { mode: "flat", flat_credits: 2 },
    telemetry: telemetry(),
    flatCredits: 2,
    heldCredits: 2,
  });
  assert.equal(cost.basis, "flat");
  assert.equal(cost.credits, 2);
  assert.equal(cost.wouldTake, 2);
  assert.match(cost.label, /not a measurement/i);
  assert.deepEqual(cost.breakdown, [{ unit: "operation", quantity: 1, rate: 2, credits: 2 }]);
});

test("no prices are invented when no rates are configured", () => {
  const cost = calculateEngineCost({
    model: { mode: "usage", minimum_credits: 0 },
    telemetry: telemetry(),
    flatCredits: 0,
    heldCredits: 0,
  });
  assert.equal(cost.credits, 0);
  assert.equal(cost.wouldTake, 0);
  assert.deepEqual(cost.breakdown, []);
  assert.deepEqual(cost.rules, []);
});

test("a complete completed attempt yields a measured cost with a visible breakdown", () => {
  const cost = calculateEngineCost({
    model: USAGE_MODEL,
    telemetry: telemetry(),
    flatCredits: 1,
    heldCredits: 20,
  });
  assert.equal(cost.basis, "measured");
  assert.equal(cost.telemetry_complete, true);
  assert.equal(cost.credits, 18);
  assert.equal(cost.wouldTake, 18);
  assert.deepEqual(
    cost.breakdown.map((row) => row.unit).sort(),
    ["analysis_minute", "gpu_minute", "model_call", "output_minute", "render_minute", "source_minute"],
  );
  assert.ok(cost.rules.some((rule) => rule.key === "per_gpu_minute"));
  assert.equal(cost.inputs.source_duration_seconds.value, 120);
});

test("a charge can never exceed the reservation", () => {
  const cost = calculateEngineCost({
    model: USAGE_MODEL,
    telemetry: telemetry(),
    flatCredits: 1,
    heldCredits: 5,
  });
  assert.equal(cost.basis, "measured");
  assert.equal(cost.credits, 18);
  assert.equal(cost.wouldTake, 5);
  assert.equal(cost.held, 5);
});

test("nothing is taken when nothing was reserved", () => {
  const cost = calculateEngineCost({
    model: USAGE_MODEL,
    telemetry: telemetry(),
    flatCredits: 1,
    heldCredits: 0,
  });
  assert.equal(cost.credits, 18);
  assert.equal(cost.wouldTake, 0);
});

test("incomplete telemetry is an estimate and the reservation stays the ceiling", () => {
  const partial = telemetry({ resources: { model_calls: 4 } });
  const cost = calculateEngineCost({
    model: USAGE_MODEL,
    telemetry: partial,
    flatCredits: 1,
    heldCredits: 6,
  });
  assert.equal(cost.basis, "reserved");
  assert.equal(cost.wouldTake, 6);
  assert.equal(cost.telemetry_complete, false);
  assert.ok(cost.missing.includes("gpu_seconds"));
  assert.match(cost.label, /not complete enough to price/i);
});

test("a failed attempt is never a measured cost even with every number present", () => {
  const failed = telemetry({ outcome: "failed" });
  const cost = calculateEngineCost({
    model: USAGE_MODEL,
    telemetry: failed,
    flatCredits: 1,
    heldCredits: 4,
  });
  assert.equal(cost.basis, "reserved");
  assert.equal(cost.telemetry_complete, false);
  assert.equal(cost.outcome, "failed");
});

test("estimated values are carried as inputs but never priced", () => {
  const estimated = telemetry({ resources: { gpu_seconds: { value: 600, kind: "estimated" }, model_calls: 4 } });
  const cost = calculateEngineCost({
    model: USAGE_MODEL,
    telemetry: estimated,
    flatCredits: 1,
    heldCredits: 9,
  });
  assert.equal("gpu_seconds" in cost.inputs, false);
  assert.equal(cost.basis, "reserved");
  assert.ok(!cost.breakdown.some((row) => row.unit === "gpu_minute"));
});

test("output characteristics can multiply the workload total", () => {
  const base = calculateEngineCost({ model: USAGE_MODEL, telemetry: telemetry(), flatCredits: 1, heldCredits: 100 });
  const doubled = calculateEngineCost({
    model: { ...USAGE_MODEL, output_multiplier: 2 },
    telemetry: telemetry(),
    flatCredits: 1,
    heldCredits: 100,
  });
  assert.equal(base.multiplier, 1);
  assert.equal(doubled.multiplier, 2);
  // 17.5 credits of workload becomes 35 before rounding, so the doubled figure is 35, not 36.
  assert.equal(base.credits, 18);
  assert.equal(doubled.credits, 35);
  assert.ok(doubled.rules.some((rule) => rule.key === "output_multiplier"));
});

test("extra workload rules are priced only when configured", () => {
  const withRules = calculateEngineCost({
    model: { ...USAGE_MODEL, per_transcription_minute: 3, per_vision_minute: 2, per_editorial_minute: 1 },
    telemetry: telemetry({
      timing: { analysis_seconds: 0, transcription_seconds: 60, vision_seconds: 60, editorial_seconds: 60, render_seconds: 0 },
    }),
    flatCredits: 1,
    heldCredits: 100,
  });
  const units = withRules.breakdown.map((row) => row.unit);
  assert.ok(units.includes("transcription_minute"));
  assert.ok(units.includes("vision_minute"));
  assert.ok(units.includes("editorial_minute"));
});

test("the stored snapshot keeps the arithmetic and drops nothing that explains it", () => {
  const cost = calculateEngineCost({ model: USAGE_MODEL, telemetry: telemetry(), flatCredits: 1, heldCredits: 20 });
  const snapshot = costSnapshot(cost);
  assert.equal(snapshot.basis, "measured");
  assert.equal(snapshot.credits, 18);
  assert.equal(snapshot.wouldTake, 18);
  assert.equal(snapshot.breakdown.length, cost.breakdown.length);
  assert.equal(snapshot.telemetry_complete, true);
  assert.ok(snapshot.rules.length > 0);
});

test("completeness wording never overstates what was reported", () => {
  assert.equal(describeCompleteness(null).label, "absent");
  assert.equal(
    describeCompleteness({ measured: 0, estimated: 0, fields: 30, costMissing: ["gpu_seconds"] }).label,
    "absent",
  );
  const partial = describeCompleteness({ measured: 24, fields: 30, costMissing: ["gpu_seconds"] });
  assert.equal(partial.label, "partial");
  assert.match(partial.detail, /1 needed/);
  assert.equal(describeCompleteness({ measured: 30, fields: 30, costMissing: [] }).label, "complete");
});