// Output evidence and attempt-number concurrency, through the modules the live endpoint runs.
//
// A measured output duration is a claim about a render. These tests hold the settlement decision to
// what storage can confirm: an object that exists, at the size and digest the engine reported, for a
// job whose render and upload the engine declared. Everything below is synthetic — an in-memory
// bucket and an in-memory ledger — and proves the control plane's rules, not a real Rust client.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  createSyntheticWorld,
  registerJob,
  advanceJob,
  simulateReconcile,
  report,
  reportConcurrent,
  telemetryPayload,
  storeOutput,
  removeOutput,
  outputKeyFor,
} from "../src/lib/engine/synthetic/scenario.js";
import { accountState } from "../src/lib/commerce/credits.js";
import { expectedAttemptNumber } from "../src/lib/engine/attempts.js";
import { contractDescriptor } from "../src/lib/engine/telemetry-contract.js";
import { outputEvidence } from "../src/lib/engine/output-evidence.js";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const T = (n) => `2026-12-29T14:0${n}:00.000Z`;

function heldWorld() {
  const world = createSyntheticWorld();
  registerJob(world, { id: "job-1", status: "rendering", stage: "render" });
  simulateReconcile(world, world.jobs.get("job-1"));
  return world;
}

const attempt = (world, overrides = {}) =>
  telemetryPayload(world, { jobId: "job-1", attemptId: "attempt-1", startedAt: T(1), completedAt: T(2), ...overrides });

// A job the worker already marked completed: the only state in which a report may settle anything.
function completedWorld() {
  const world = heldWorld();
  advanceJob(world, "job-1", { status: "completed", progress: 100 });
  return world;
}

function expectReleased(step, { disposition = "unverified", code = null } = {}) {
  assert.equal(step.body.accepted, true);
  assert.equal(step.body.attempt.output_disposition, disposition);
  assert.equal(step.body.attempt.billing.chargeable, false);
  assert.equal(step.body.attempt.billing.settlement_blocked, true);
  assert.equal(step.body.attempt.billing.reconciliation, "release");
  assert.equal(step.body.attempt.billing.state, "released");
  if (code) assert.ok(step.body.attempt.billing.evidence_problems.includes(code), `expected ${code}`);
}

// A — output verification ----------------------------------------------------------------------

test("A1. a completed render whose object storage confirms settles once", () => {
  const world = completedWorld();
  const step = report(world, attempt(world));

  assert.equal(step.status, 200);
  assert.equal(step.body.attempt.output_disposition, "complete");
  assert.equal(step.body.attempt.output_stage, "output_verified");
  assert.equal(step.body.attempt.billing.chargeable, true);
  assert.equal(step.body.attempt.billing.settlement_blocked, false);
  assert.equal(step.body.attempt.billing.reconciliation, "settle");
  assert.equal(step.body.attempt.billing.settled_credits, 1);

  const stored = world.attempts[0];
  assert.equal(stored.evidence.stages.render_completed, true);
  assert.equal(stored.evidence.stages.upload_completed, true);
  assert.equal(stored.evidence.stages.output_verified, true);
  assert.equal(stored.evidence.stages.customer_delivered, false);
  assert.equal(stored.evidence.checks.size_compared, true);
  assert.equal(stored.evidence.checks.checksum_compared, true);

  const state = accountState(world.account);
  assert.equal(state.spent, 1);
  assert.equal(state.reserved, 0);
});

test("A2. a missing output object is never billed, whatever the duration says", () => {
  const world = completedWorld();
  removeOutput(world, "job-1");

  const step = report(world, attempt(world));
  expectReleased(step, { code: "output_object_missing" });
  assert.equal(step.body.attempt.evidence?.reached ?? world.attempts[0].evidence.reached, "upload_completed");

  const state = accountState(world.account);
  assert.equal(state.spent, 0);
  assert.equal(state.reserved, 0, "the hold is released, not stranded");
  assert.equal(state.balance, 5);
});

test("A3. a corrupt checksum blocks settlement", () => {
  const world = completedWorld();
  storeOutput(world, "job-1", { sha256: "0".repeat(64) });

  const step = report(world, attempt(world));
  expectReleased(step, { code: "output_checksum_mismatch" });
  assert.equal(accountState(world.account).spent, 0);
});

test("A4. an incorrect file size blocks settlement", () => {
  const world = completedWorld();
  storeOutput(world, "job-1", { size: 1024 });

  const step = report(world, attempt(world));
  expectReleased(step, { code: "output_size_mismatch" });
  assert.equal(accountState(world.account).spent, 0);
});

test("A5. a failed upload blocks settlement even when the render finished", () => {
  const world = completedWorld();
  const step = report(world, attempt(world, { uploadCompleted: false }));

  expectReleased(step, { code: "upload_not_reported" });
  assert.equal(step.body.attempt.output_stage, "render_completed");
  assert.equal(accountState(world.account).spent, 0);
});

test("A6. storage that cannot verify the object blocks settlement", () => {
  const world = completedWorld();
  world.storageConfigured = false;

  const step = report(world, attempt(world));
  expectReleased(step, { code: "storage_not_configured" });
  assert.equal(world.attempts[0].evidence.storage.checked, false);
  assert.equal(accountState(world.account).spent, 0);
});

test("A7. a missing digest, an unreadable file or an unfinished render each block settlement", () => {
  const noChecksum = completedWorld();
  const missing = report(noChecksum, attempt(noChecksum, { sha256: "" }));
  expectReleased(missing, { code: "output_checksum_missing" });

  const malformed = completedWorld();
  const broken = report(malformed, attempt(malformed, { sha256: "not-a-digest" }));
  expectReleased(broken, { code: "output_checksum_malformed" });

  const unreadable = completedWorld();
  const unreadableStep = report(unreadable, attempt(unreadable, { readable: false }));
  expectReleased(unreadableStep, { code: "output_not_readable" });

  const noRender = completedWorld();
  const unfinished = report(noRender, attempt(noRender, { renderCompleted: false }));
  expectReleased(unfinished, { code: "render_not_reported" });
  assert.equal(noRender.attempts[0].evidence.reached, null);
});

test("A8. a replayed upload report is recorded once and never charged twice", () => {
  const world = completedWorld();
  const payload = attempt(world);
  const first = report(world, payload);
  assert.equal(first.body.attempt.billing.reconciliation, "settle");
  assert.equal(accountState(world.account).spent, 1);

  const replay = report(world, payload);
  assert.equal(replay.status, 200);
  assert.equal(replay.body.accepted, false);
  assert.equal(replay.body.reason, "duplicate_report");
  assert.equal(world.attempts.length, 1, "one attempt, not two");
  assert.equal(world.attempts[0].duplicate_count, 1);
  assert.equal(accountState(world.account).spent, 1, "no second charge");
});

test("A9. a customer download is a later stage, never proof of a delivered file", () => {
  const world = completedWorld();
  report(world, attempt(world));
  assert.equal(accountState(world.account).spent, 1);

  // The customer downloads: the delivery stage is reached on a fresh attempt, and nothing is billed
  // a second time for it.
  advanceJob(world, "job-1", { delivered: true });
  const afterDownload = report(
    world,
    attempt(world, { attemptId: "attempt-2", attemptNumber: 2, startedAt: T(3), completedAt: T(4) }),
  );
  assert.equal(afterDownload.body.attempt.output_stage, "customer_delivered");
  assert.equal(afterDownload.body.attempt.billing.reconciliation, "none");
  assert.equal(accountState(world.account).spent, 1);

  // The reverse is not true: a download cannot rescue output that was never uploaded.
  const downloaded = completedWorld();
  advanceJob(downloaded, "job-1", { delivered: true });
  removeOutput(downloaded, "job-1");
  const noObject = report(downloaded, attempt(downloaded));
  expectReleased(noObject, { code: "output_object_missing" });
  assert.equal(downloaded.attempts[0].evidence.stages.customer_delivered, false);
  assert.equal(accountState(downloaded.account).spent, 0);
});

test("A10. the hold stays held until the job is terminal and the output is verified", () => {
  const world = heldWorld();
  const early = report(world, attempt(world));
  assert.equal(early.body.attempt.output_disposition, "complete");
  assert.equal(early.body.attempt.billing.reconciliation, "none", "an active job settles nothing");
  assert.equal(early.body.attempt.billing.state, "held");
  assert.equal(accountState(world.account).spent, 0);

  advanceJob(world, "job-1", { status: "completed", progress: 100 });
  const settled = report(
    world,
    attempt(world, { attemptId: "attempt-2", attemptNumber: 2, startedAt: T(3), completedAt: T(4) }),
  );
  assert.equal(settled.body.attempt.billing.reconciliation, "settle");
  assert.equal(accountState(world.account).spent, 1);
});

test("A11. a release is final: a later verified report cannot charge the released hold", () => {
  const world = completedWorld();
  removeOutput(world, "job-1");
  const released = report(world, attempt(world));
  assert.equal(released.body.attempt.billing.reconciliation, "release");
  assert.equal(accountState(world.account).reserved, 0);

  storeOutput(world, "job-1");
  const late = report(
    world,
    attempt(world, { attemptId: "attempt-2", attemptNumber: 2, startedAt: T(3), completedAt: T(4) }),
  );
  assert.equal(late.body.attempt.output_disposition, "complete");
  assert.equal(late.body.attempt.billing.reconciliation, "none", "nothing is held to settle");
  assert.equal(accountState(world.account).spent, 0, "the customer keeps the credit");
});

test("A12. the evidence stages are ordered and reported honestly", () => {
  const declared = outputEvidence({
    report: { outcome: "completed", fields: {} },
  });
  assert.equal(declared.reached, null);
  assert.equal(declared.disposition, "unverified");
  assert.equal(declared.declared_complete, false);

  const descriptor = contractDescriptor();
  for (const key of ["output_object_key", "output_size_bytes", "output_sha256", "render_completed", "upload_completed"]) {
    assert.ok(descriptor.output_evidence_fields.includes(key), `${key} is part of the evidence contract`);
    assert.ok(descriptor.fields.some((field) => field.key === key), `${key} is a contract field`);
  }
  assert.deepEqual(descriptor.output_stages, [
    "render_completed",
    "upload_completed",
    "output_verified",
    "customer_delivered",
  ]);
});

// B — concurrent attempt creation --------------------------------------------------------------

test("B1. two simultaneous requests cannot both own the same attempt number", () => {
  const world = completedWorld();
  const results = reportConcurrent(world, [
    attempt(world, { attemptId: "attempt-a", attemptNumber: 1, startedAt: T(1), completedAt: T(2) }),
    attempt(world, { attemptId: "attempt-b", attemptNumber: 1, startedAt: T(1), completedAt: T(2) }),
  ]);

  const accepted = results.filter((step) => step.status === 200);
  const rejected = results.filter((step) => step.status === 409);
  assert.equal(accepted.length, 1, "exactly one request keeps the slot");
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].body.reason, "attempt_number_in_use");
  assert.equal(rejected[0].body.conflicting_attempt_id, accepted[0].body.attempt.attempt_id);

  const stored = world.attempts;
  assert.equal(stored.length, 2, "both writes happened; only one is accepted");
  assert.equal(stored.filter((row) => row.status === "accepted").length, 1);
  assert.equal(stored.filter((row) => row.status === "rejected").length, 1);
  assert.match(stored.find((row) => row.status === "rejected").note, /Lost attempt number 1/);

  assert.equal(accountState(world.account).spent, 1, "one finished video, one charge");
  assert.equal(world.rows.filter((row) => row.kind === "spend").length, 1);
});

test("B2. concurrent retries leave one winner and a correct next number", () => {
  const world = completedWorld();
  report(world, attempt(world, { attemptId: "attempt-1", attemptNumber: 1, startedAt: T(1), completedAt: T(2) }));

  const results = reportConcurrent(world, [
    attempt(world, { attemptId: "attempt-2", attemptNumber: 2, startedAt: T(3), completedAt: T(4) }),
    attempt(world, { attemptId: "attempt-3", attemptNumber: 2, startedAt: T(3), completedAt: T(4) }),
  ]);

  assert.equal(results.filter((step) => step.status === 200).length, 1);
  assert.equal(results.filter((step) => step.status === 409).length, 1);

  // A rejected record never occupied its number, so the chain still ends at 2.
  assert.equal(expectedAttemptNumber(world.attempts), 3);
  const next = report(
    world,
    attempt(world, { attemptId: "attempt-4", attemptNumber: 3, startedAt: T(5), completedAt: T(6) }),
  );
  assert.equal(next.body.accepted, true);
  assert.equal(next.body.attempt.attempt_number, 3);
  assert.equal(accountState(world.account).spent, 1, "still one charge for one job");
});

test("B3. a race cannot settle twice, and a restart keeps the chain intact", () => {
  const world = completedWorld();
  report(world, attempt(world, { attemptId: "attempt-1", attemptNumber: 1, startedAt: T(1), completedAt: T(2) }));
  assert.equal(accountState(world.account).spent, 1);

  // The engine restarts and replays its own attempt id: one attempt, marked as a restart, no charge.
  const restart = report(
    world,
    attempt(world, { attemptId: "attempt-1", attemptNumber: 1, startedAt: T(3), completedAt: T(4), engineVersion: "rust-synthetic-0.3.0" }),
  );
  assert.equal(restart.body.accepted, true);
  assert.equal(restart.body.attempt.restart_detected, true);
  assert.equal(world.attempts.length, 1);
  assert.equal(accountState(world.account).spent, 1);
});

test("B4. the endpoint arbitrates the slot and verifies the object before it settles", () => {
  const route = source("src/routes/api/public-routes/engine.js");

  assert.match(route, /probeOutputObject\(\{ objectKey \}\)/);
  assert.match(route, /arbitrateAttemptSlot\(/);
  assert.match(route, /settlementGate: evaluation\.settlementGate/);
  assert.match(route, /status: "rejected"/);
  // The engine's own authentication is untouched by this pass.
  assert.match(route, /secrets\.get\("ENGINE_TOKEN"\)/);
  assert.match(route, /function sameSecret/);
  // And nothing here reaches into worker API v5's lifecycle: the route only reads the job.
  assert.equal(/RenderJob\.update|RenderJob\.create|RenderJob\.delete/.test(route), false);
});

test("B5. the synthetic bucket is keyed exactly like the real one", () => {
  const world = completedWorld();
  assert.ok(world.storage[outputKeyFor("job-1")], "the registered job has an object to report");
  assert.equal(world.storage[outputKeyFor("job-1")].size, 48000000);
});

// C — post-render probe ------------------------------------------------------------------------

// Storage proves an object is there. It cannot prove the object is a decodable video, so the engine's
// own FFprobe inspection is a separate requirement: present, consistent, and describing a real file.

test("C1. a completion without a probe is not verified", () => {
  const world = completedWorld();
  const payload = attempt(world);
  delete payload.probe_ok;
  const step = report(world, payload);

  expectReleased(step, { code: "probe_not_reported" });
  assert.equal(world.attempts[0].evidence.reached, "upload_completed");
  assert.equal(world.attempts[0].evidence.checks.probe_checked, false);
  assert.equal(accountState(world.account).spent, 0);
});

test("C2. a failed FFprobe inspection blocks settlement", () => {
  const world = completedWorld();
  const step = report(world, attempt(world, { probeOk: false }));
  expectReleased(step, { code: "probe_failed" });
  assert.equal(accountState(world.account).spent, 0);
});

test("C3. a probed file with no video stream is not a finished video", () => {
  const world = completedWorld();
  const step = report(world, attempt(world, { probeVideoStreams: 0 }));
  expectReleased(step, { code: "probe_video_missing" });
  assert.equal(accountState(world.account).spent, 0);
});

test("C4. a probe that disagrees with the report blocks settlement", () => {
  const duration = completedWorld();
  expectReleased(report(duration, attempt(duration, { probeDuration: 12 })), { code: "probe_duration_mismatch" });

  const size = completedWorld();
  expectReleased(report(size, attempt(size, { probeSize: 1024 })), { code: "probe_size_mismatch" });

  const resolution = completedWorld();
  expectReleased(report(resolution, attempt(resolution, { probeWidth: 720 })), { code: "probe_resolution_mismatch" });

  const fps = completedWorld();
  expectReleased(report(fps, attempt(fps, { probeFps: 24 })), { code: "probe_fps_mismatch" });

  const container = completedWorld();
  expectReleased(report(container, attempt(container, { probeContainer: "mkv" })), { code: "probe_container_mismatch" });
});

test("C5. a missing audio stream is a failure unless the report says audio was not required", () => {
  const required = completedWorld();
  expectReleased(report(required, attempt(required, { probeAudioStreams: 0 })), { code: "probe_audio_missing" });

  const silent = completedWorld();
  const step = report(silent, attempt(silent, { probeAudioStreams: 0, audioRequired: false }));
  assert.equal(step.body.accepted, true);
  assert.equal(step.body.attempt.output_stage, "output_verified");
  assert.equal(step.body.attempt.billing.reconciliation, "settle");
  assert.equal(accountState(silent.account).spent, 1);
});

test("C6. the probe fields are part of the published contract", () => {
  const descriptor = contractDescriptor();
  for (const key of [
    "probe_ok",
    "probe_container",
    "probe_video_streams",
    "probe_audio_streams",
    "probe_duration_seconds",
    "probe_width",
    "probe_height",
    "probe_fps",
    "probe_size_bytes",
    "audio_required",
  ]) {
    assert.ok(descriptor.output_probe_fields.includes(key), `${key} is a probe field`);
    assert.ok(descriptor.fields.some((field) => field.key === key), `${key} is a contract field`);
  }
});

test("C7. the legacy job_status policy still settles on the declaration alone", () => {
  const world = completedWorld();
  world.settings.output_verification = "job_status";
  const payload = attempt(world);
  delete payload.probe_ok;

  const step = report(world, payload);
  assert.equal(step.body.accepted, true);
  // The disposition stays honest about the evidence: it was not verified. The policy only decides
  // whether the operator has accepted that risk.
  assert.equal(step.body.attempt.output_disposition, "unverified");
  assert.equal(world.attempts[0].evidence.declared_complete, true);
  assert.equal(step.body.attempt.billing.settlement_policy, "job_status");
  assert.equal(step.body.attempt.billing.reconciliation, "settle");
  assert.equal(accountState(world.account).spent, 1);
});