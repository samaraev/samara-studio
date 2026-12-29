import test from "node:test";
import assert from "node:assert/strict";
import {
  CONTRACT_NAME,
  CONTRACT_VERSION,
  contractDescriptor,
  normalizeReport,
  parseContractVersion,
  reportFingerprint,
  telemetryCompleteness,
  usageForCosting,
} from "../src/lib/engine/telemetry-contract.js";

function fullReport(overrides = {}) {
  return {
    contract: CONTRACT_NAME,
    job_id: "job-1",
    project_id: "project-1",
    attempt_id: "attempt-1",
    engine_version: "samara-engine 0.3.1",
    engine_id: "engine-local",
    started_at: "2026-12-29T10:00:00.000Z",
    completed_at: "2026-12-29T10:04:30.000Z",
    source: { duration_seconds: 612, width: 1920, height: 1080, fps: 30 },
    audio_duration_seconds: 611,
    speakers_detected: 1,
    timing: {
      analysis_seconds: 42,
      transcription_seconds: 18,
      vision_seconds: 12,
      editorial_seconds: 6,
      render_seconds: 96,
    },
    resources: { gpu_seconds: 210, cpu_seconds: 320, peak_vram_mb: 8120, peak_ram_mb: 6400, model_calls: 14 },
    models: [{ name: "whisper", version: "large-v3", quantization: "int8", role: "transcription" }],
    output: { duration_seconds: 58, width: 1080, height: 1920, fps: 30 },
    outcome: "completed",
    attempt_number: 1,
    max_attempts: 3,
    ...overrides,
  };
}

test("a complete report is accepted and keeps every measured value", () => {
  const { ok, errors, report } = normalizeReport(fullReport());
  assert.equal(ok, true);
  assert.deepEqual(errors, []);
  assert.equal(report.job_id, "job-1");
  assert.equal(report.attempt_id, "attempt-1");
  assert.equal(report.fields.source_duration_seconds.value, 612);
  assert.equal(report.fields.source_duration_seconds.kind, "measured");
  assert.equal(report.fields.output_height.value, 1920);
  assert.equal(report.fields.models.value.length, 1);
  assert.equal(report.completeness.label, "complete");
  assert.equal(report.completeness.costComplete, true);
});

test("a value the engine did not send is unavailable, never zero", () => {
  const raw = fullReport();
  delete raw.resources.gpu_seconds;
  const { report } = normalizeReport(raw);
  assert.equal(report.fields.gpu_seconds.kind, "unavailable");
  assert.equal(report.fields.gpu_seconds.value, null);
  assert.equal("gpu_seconds" in report.values, false);
  assert.equal(report.completeness.label, "partial");
  assert.ok(report.completeness.costMissing.includes("gpu_seconds"));
});

test("an estimated value stays an estimate and never enters the measured values", () => {
  const raw = fullReport({ resources: { gpu_seconds: { value: 200, kind: "estimated" }, model_calls: 14 } });
  const { report } = normalizeReport(raw);
  assert.equal(report.fields.gpu_seconds.kind, "estimated");
  assert.equal(report.fields.gpu_seconds.value, 200);
  assert.equal("gpu_seconds" in report.values, false);
  assert.equal(report.completeness.estimated, 1);
});

test("not_applicable is preserved as a declared kind", () => {
  const raw = fullReport({ outcome: "failed", output: { duration_seconds: { kind: "not_applicable" } } });
  const { report } = normalizeReport(raw);
  assert.equal(report.fields.output_duration_seconds.kind, "not_applicable");
  assert.equal(report.fields.output_duration_seconds.value, null);
});

test("identity is required: a report without a job or attempt is refused", () => {
  const noJob = normalizeReport(fullReport({ job_id: undefined }));
  assert.equal(noJob.ok, false);
  assert.ok(noJob.errors.some((error) => error.code === "job_id_required"));

  const noAttempt = normalizeReport(fullReport({ attempt_id: "" }));
  assert.equal(noAttempt.ok, false);
  assert.ok(noAttempt.errors.some((error) => error.code === "attempt_id_required"));
});

test("an unsupported contract version is refused, not guessed at", () => {
  const parsed = parseContractVersion("samara.engine.telemetry/99");
  assert.equal(parsed.ok, false);
  const { ok, errors } = normalizeReport(fullReport({ contract: "samara.engine.telemetry/99" }));
  assert.equal(ok, false);
  assert.equal(errors[0].code, "unsupported_contract_version");
});

test("the current version is accepted in every documented spelling", () => {
  for (const value of [CONTRACT_VERSION, String(CONTRACT_VERSION), CONTRACT_NAME, undefined]) {
    assert.equal(parseContractVersion(value).ok, true);
  }
});

test("a negative or non-numeric value is treated as unavailable", () => {
  const raw = fullReport({ timing: { analysis_seconds: -4, render_seconds: "not a number" } });
  const { report, warnings } = normalizeReport(raw);
  assert.equal(report.fields.analysis_seconds.kind, "unavailable");
  assert.equal(report.fields.render_seconds.kind, "unavailable");
  assert.ok(warnings.some((warning) => warning.code === "invalid_number"));
});

test("an invalid outcome is refused as a value rather than mapped", () => {
  const { report } = normalizeReport(fullReport({ outcome: "probably fine" }));
  assert.equal(report.fields.outcome.kind, "unavailable");
  assert.equal(report.outcome, null);
});

test("the fingerprint identifies content, not arrival", () => {
  const first = normalizeReport(fullReport()).report;
  const second = normalizeReport(fullReport()).report;
  assert.equal(first.fingerprint, second.fingerprint);

  const changed = normalizeReport(fullReport({ timing: { ...fullReport().timing, render_seconds: 97 } })).report;
  assert.notEqual(first.fingerprint, changed.fingerprint);
});

test("usage for costing contains measured numbers only", () => {
  const raw = fullReport({
    timing: { analysis_seconds: 42, render_seconds: 96 },
    resources: { gpu_seconds: { value: 210, kind: "estimated" }, model_calls: 14 },
  });
  const usage = usageForCosting(normalizeReport(raw).report);
  assert.equal(usage.source_duration_seconds, 612);
  assert.equal(usage.model_calls, 14);
  assert.equal("gpu_seconds" in usage, false);
  assert.equal(usage.completed, true);
});

test("completeness counts kinds and reports what is missing", () => {
  const fields = {
    outcome: { value: "completed", kind: "measured" },
    job_id: { value: "j", kind: "measured" },
    attempt_id: { value: "a", kind: "measured" },
    engine_version: { value: "v", kind: "measured" },
    source_duration_seconds: { value: 60, kind: "measured" },
    analysis_seconds: { value: null, kind: "unavailable" },
  };
  const completeness = telemetryCompleteness(fields);
  assert.equal(completeness.measured, 5);
  assert.equal(completeness.unavailable, 1);
  assert.equal(completeness.label, "partial");
  assert.ok(completeness.costMissing.includes("analysis_seconds"));
});

test("the descriptor the engine reads matches the fields that are validated", () => {
  const descriptor = contractDescriptor();
  assert.equal(descriptor.contract, CONTRACT_NAME);
  assert.equal(descriptor.version, CONTRACT_VERSION);
  assert.ok(descriptor.fields.length >= 25);
  const keys = descriptor.fields.map((field) => field.key);
  for (const key of [
    "job_id",
    "attempt_id",
    "engine_version",
    "source_duration_seconds",
    "transcription_seconds",
    "vision_seconds",
    "editorial_seconds",
    "gpu_seconds",
    "peak_vram_mb",
    "models",
    "output_duration_seconds",
    "outcome",
    "error_category",
    "attempt_number",
  ]) {
    assert.ok(keys.includes(key), `${key} missing from descriptor`);
  }
  assert.deepEqual(descriptor.supported_versions, [1]);
});