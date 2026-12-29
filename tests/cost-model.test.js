import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_COST_MODEL,
  estimateCredits,
  holdCredits,
  readCostModel,
  settlementCredits,
  usageCompleteness,
} from "../src/lib/commerce/cost-model.js";

const FULL_USAGE = {
  source_duration_seconds: 60,
  analysis_seconds: 30,
  model_calls: 3,
  gpu_seconds: 120,
  render_seconds: 20,
  output_duration_seconds: 30,
  completed: true,
};

test("the default model is a flat price, not a measurement", () => {
  const model = readCostModel({});
  assert.equal(model.mode, "flat");
  assert.equal(model.flat_credits, DEFAULT_COST_MODEL.flat_credits);
});

test("a flat model charges the flat amount and says so", () => {
  const result = estimateCredits({ model: { mode: "flat", flat_credits: 2 } });
  assert.equal(result.credits, 2);
  assert.equal(result.basis, "flat");
  assert.equal(result.breakdown.length, 1);
});

test("usage pricing sums the reported units", () => {
  const result = estimateCredits({
    model: {
      mode: "usage",
      per_gpu_minute: 10,
      per_output_minute: 1,
      minimum_credits: 0,
    },
    usage: FULL_USAGE,
  });
  // 2 GPU minutes at 10 = 20, plus half an output minute at 1 = 0.5, rounded up.
  assert.equal(result.credits, 21);
  assert.equal(result.basis, "measured");
  assert.equal(result.breakdown.length, 2);
});

test("partial usage is an estimate, never a measured cost", () => {
  const result = estimateCredits({
    model: { mode: "usage", per_gpu_minute: 10, minimum_credits: 1 },
    usage: { gpu_seconds: 120, output_duration_seconds: 30, completed: false },
  });
  assert.equal(result.basis, "estimated");
  assert.ok(result.missing.includes("render_seconds"));
  assert.match(result.note, /estimate/i);
});

test("a job that did not complete cannot be measured", () => {
  const usage = { ...FULL_USAGE, completed: false };
  assert.equal(usageCompleteness(usage).complete, false);
  const result = estimateCredits({ model: { mode: "usage", per_gpu_minute: 1 }, usage });
  assert.equal(result.basis, "estimated");
});

test("the minimum credits floor applies", () => {
  const result = estimateCredits({
    model: { mode: "usage", per_model_call: 0.01, minimum_credits: 3 },
    usage: { ...FULL_USAGE, model_calls: 1 },
  });
  assert.equal(result.credits, 3);
});

test("rounding can be configured", () => {
  const model = { mode: "usage", per_model_call: 0.5, minimum_credits: 0, rounding: "round" };
  assert.equal(estimateCredits({ model, usage: { ...FULL_USAGE, model_calls: 1 } }).credits, 1);
});

test("a measured cost is used at settlement", () => {
  const result = settlementCredits({
    model: { mode: "usage", per_gpu_minute: 10, minimum_credits: 0 },
    usage: FULL_USAGE,
    heldCredits: 1,
  });
  assert.equal(result.basis, "measured");
  assert.equal(result.credits, 20);
});

test("an estimate at settlement never exceeds the hold", () => {
  const result = settlementCredits({
    model: { mode: "usage", per_gpu_minute: 100, minimum_credits: 0 },
    usage: { gpu_seconds: 600 },
    heldCredits: 4,
  });
  assert.equal(result.credits, 4);
  assert.equal(result.basis, "reserved");
});

test("the hold is deterministic", () => {
  assert.equal(holdCredits({ flatCredits: 2 }), 2);
  assert.equal(holdCredits({ model: { mode: "usage", minimum_credits: 5 }, flatCredits: 2 }), 5);
});

test("an unknown mode falls back to flat", () => {
  assert.equal(readCostModel({ cost_model: { mode: "nonsense" } }).mode, "flat");
});