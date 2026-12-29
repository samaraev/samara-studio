// The synthetic integration run for the local Rust engine. No database, no network, no secret.
//
// Every decision asserted here comes from the modules the live endpoint runs: validation, duplicate
// and ordering rules, cost derivation, billing views and the pinning rule. What is simulated is the
// entity writes and the ledger rows, which mirror ledger.server.js. A passing run is evidence about
// the contract and the control plane, not about a real Rust client.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  createSyntheticWorld,
  registerJob,
  advanceJob,
  simulateReconcile,
  report,
  statusFor,
  acknowledgement,
  contractHandshake,
  diagnostics,
  runSyntheticLifecycle,
  telemetryPayload,
} from "../src/lib/engine/synthetic/scenario.js";
import { engineAuthorised } from "../src/lib/engine/ingest.js";
import { CONTRACT_NAME, CONTRACT_VERSION } from "../src/lib/engine/telemetry-contract.js";
import { jobPhase, reportedPercent } from "../src/lib/engine/job-phases.js";
import { accountState } from "../src/lib/commerce/credits.js";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const stepNamed = (run, label) => {
  const found = run.steps.find((step) => step.label === label);
  assert.ok(found, `missing synthetic step: ${label}`);
  return found;
};

// 1 -------------------------------------------------------------------------------------------
test("1. a synthetic engine registers with a machine id, and only that machine may report", () => {
  const world = createSyntheticWorld();
  registerJob(world, { id: "job-1" });
  assert.equal(world.engine.engine_id, "synthetic-win-01");
  assert.equal(world.customer.user_id, "synthetic-customer-1");

  assert.equal(engineAuthorised({ claimed: "synthetic-win-01", pinned: "synthetic-win-01" }).ok, true);
  const other = engineAuthorised({ claimed: "synthetic-win-02", pinned: "synthetic-win-01" });
  assert.equal(other.ok, false);
  assert.equal(other.status, 403);
  assert.equal(other.body.error, "engine_not_authorised");
  // With no pinning configured, the token alone is the credential.
  assert.equal(engineAuthorised({ claimed: "any-machine", pinned: "" }).ok, true);

  const foreign = report(world, {
    ...telemetryPayload(world, { jobId: "job-1", attemptId: "a1", startedAt: "2026-12-29T12:00:00Z", completedAt: "2026-12-29T12:01:00Z" }),
    engine_id: "synthetic-win-02",
  });
  assert.equal(foreign.status, 403);
  assert.equal(foreign.body.error, "engine_not_authorised");

  // A job another machine holds refuses telemetry even from the authorised engine.
  advanceJob(world, "job-1", { worker_id: "synthetic-win-02" });
  const notYours = report(
    world,
    telemetryPayload(world, {
      jobId: "job-1",
      attemptId: "a2",
      attemptNumber: 1,
      startedAt: "2026-12-29T12:00:00Z",
      completedAt: "2026-12-29T12:01:00Z",
    }),
  );
  assert.equal(notYours.status, 403);
  assert.equal(notYours.body.error, "job_not_yours");
});

// 2 -------------------------------------------------------------------------------------------
test("2. the contract is retrievable and a newer version is refused", () => {
  const handshake = contractHandshake(createSyntheticWorld());
  assert.equal(handshake.contract, CONTRACT_NAME);
  assert.equal(handshake.version, CONTRACT_VERSION);
  assert.deepEqual(handshake.supported, [1]);
  assert.equal(handshake.accepted.ok, true);
  assert.equal(handshake.accepted.version, 1);
  assert.equal(handshake.rejects_newer.ok, false);
  assert.equal(handshake.rejects_newer.version, CONTRACT_VERSION + 1);

  const world = createSyntheticWorld();
  registerJob(world, { id: "job-1" });
  const newer = report(world, {
    ...telemetryPayload(world, { jobId: "job-1", attemptId: "a1", startedAt: "2026-12-29T12:00:00Z", completedAt: "2026-12-29T12:01:00Z" }),
    contract: `samara.engine.telemetry/${CONTRACT_VERSION + 1}`,
  });
  assert.equal(newer.status, 422);
  assert.equal(newer.body.error, "invalid_report");
  assert.ok(newer.body.errors.some((error) => error.code === "unsupported_contract_version"));
  assert.equal(world.attempts.length, 0, "a refused report stores nothing");
});

// 3 -------------------------------------------------------------------------------------------
test("3. a synthetic job reports status, retry chain and cancellation acknowledgement", () => {
  const run = runSyntheticLifecycle();
  assert.equal(run.status.job_id, "synthetic-job-1");
  assert.equal(run.status.contract, CONTRACT_NAME);
  assert.deepEqual(
    run.status.retry_chain.map((attempt) => attempt.attempt_id),
    ["attempt-1", "attempt-2", "attempt-3"],
  );
  assert.equal(run.ack.stop, true);
  assert.equal(run.ack.reason, "job_completed");

  const world = createSyntheticWorld();
  registerJob(world, { id: "job-1", status: "rendering", stage: "render" });
  assert.equal(acknowledgement(world, "job-1").stop, false);
  assert.equal(acknowledgement(world, "job-1").reason, "job_active");
  assert.equal(acknowledgement(world, "missing").error, "unknown_job");

  const unknown = report(
    world,
    telemetryPayload(world, {
      jobId: "job-99",
      attemptId: "a1",
      attemptNumber: 1,
      startedAt: "2026-12-29T12:00:00Z",
      completedAt: "2026-12-29T12:01:00Z",
    }),
  );
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body.error, "unknown_job");

  const mismatched = report(
    world,
    telemetryPayload(world, {
      jobId: "job-1",
      attemptId: "a1",
      attemptNumber: 1,
      projectId: "another-project",
      startedAt: "2026-12-29T12:00:00Z",
      completedAt: "2026-12-29T12:01:00Z",
    }),
  );
  assert.equal(mismatched.status, 422);
  assert.equal(mismatched.body.error, "project_mismatch");
});

// 4 -------------------------------------------------------------------------------------------
test("4. attempts are created once per identifier and retries are numbered honestly", () => {
  const run = runSyntheticLifecycle();
  const chain = run.status.retry_chain;
  assert.equal(chain.length, 3);
  assert.equal(chain[0].attempt_number, 1);
  assert.equal(chain[1].attempt_number, 2);
  assert.equal(chain[2].attempt_number, 3);
  assert.equal(chain[1].previous_attempt_id, "attempt-1");
  assert.equal(chain[2].engine_version, "rust-synthetic-0.1.1");

  // A retry never creates a second row for the same attempt id.
  const jobOneAttempts = run.diagnostics.attempts.filter((attempt) => attempt.job_id === "synthetic-job-1");
  assert.equal(jobOneAttempts.length, 3);
  assert.equal(new Set(jobOneAttempts.map((attempt) => attempt.attempt_id)).size, 3);
  assert.equal(run.diagnostics.attempts.length, 5);
});

// 5 -------------------------------------------------------------------------------------------
test("5. progress comes from the stage the machine actually reported", () => {
  assert.equal(jobPhase({ status: "rendering", stage: "transcribe" }).id, "analysing");
  assert.equal(jobPhase({ status: "rendering", stage: "render" }).id, "rendering");
  assert.equal(jobPhase({ status: "analysing", stage: "vision-pass" }).id, "analysing");
  assert.equal(jobPhase({ status: "queued", stage: "queued" }).id, "waiting");
  assert.equal(jobPhase({ status: "completed" }).id, "ready");
  assert.equal(jobPhase({ status: "failed" }).id, "failed");
  assert.equal(jobPhase({ status: "cancelled" }).id, "cancelled");

  assert.equal(reportedPercent({ status: "queued", progress: 40 }), null, "a queued job has no percentage");
  assert.equal(reportedPercent({ status: "rendering", progress: 0 }), null);
  assert.equal(reportedPercent({ status: "rendering", progress: 55 }), 55);
  assert.equal(reportedPercent({ status: "rendering", progress: 140 }), 100);

  const run = runSyntheticLifecycle();
  const jobOne = run.diagnostics.jobs.find((job) => job.id === "synthetic-job-1");
  const jobTwo = run.diagnostics.jobs.find((job) => job.id === "synthetic-job-2");
  assert.equal(jobOne.phase, "ready");
  assert.equal(jobOne.percent, 100);
  assert.equal(jobTwo.phase, "failed");
  assert.equal(jobTwo.percent, 20, "the reported number is kept, not invented");
});

// 6 -------------------------------------------------------------------------------------------
test("6. telemetry is ingested, validated and never promoted beyond what was reported", () => {
  const run = runSyntheticLifecycle();
  const accepted = stepNamed(run, "attempt 2 after completion");
  assert.equal(accepted.status, 200);
  assert.equal(accepted.body.accepted, true);
  assert.equal(accepted.body.contract, CONTRACT_NAME);
  assert.equal(accepted.body.attempt.completeness.label, "complete");
  assert.equal(accepted.body.attempt.cost.telemetry_complete, true);
  assert.ok(accepted.body.attempt.cost.credits >= 0);

  const world = createSyntheticWorld();
  registerJob(world, { id: "job-1", status: "rendering", stage: "render" });
  const estimated = report(
    world,
    telemetryPayload(world, {
      jobId: "job-1",
      attemptId: "a1",
      attemptNumber: 1,
      startedAt: "2026-12-29T12:00:00Z",
      completedAt: "2026-12-29T12:01:00Z",
      complete: false,
    }),
  );
  assert.equal(estimated.status, 200);
  assert.equal(estimated.body.attempt.completeness.label, "partial");
  assert.equal(estimated.body.attempt.cost.telemetry_complete, false, "an estimate is not a measurement");
  assert.equal(world.attempts[0].telemetry.source_duration_seconds.kind, "estimated");

  const malformed = report(world, {
    action: "attempt",
    contract: CONTRACT_NAME,
    engine_id: world.engine.engine_id,
    engine_version: "x",
    outcome: "completed",
  });
  assert.equal(malformed.status, 422);
  assert.equal(malformed.body.error, "invalid_report");
  assert.ok(malformed.body.errors.some((error) => error.code === "job_id_required"));
});

// 7 -------------------------------------------------------------------------------------------
test("7. duplicate and out-of-order reports are refused without touching the ledger", () => {
  const run = runSyntheticLifecycle();

  const replay = stepNamed(run, "identical replay of attempt 2");
  assert.equal(replay.status, 200);
  assert.equal(replay.body.accepted, false);
  assert.equal(replay.body.duplicate, true);
  assert.equal(replay.body.reason, "duplicate_report");

  const stale = stepNamed(run, "out of order report for attempt 2");
  assert.equal(stale.status, 200);
  assert.equal(stale.body.accepted, false);
  assert.equal(stale.body.stale, true);
  assert.equal(stale.body.reason, "out_of_order_report");

  const locked = stepNamed(run, "attempt 2 rewritten as failed");
  assert.equal(locked.status, 409);
  assert.equal(locked.body.accepted, false);
  assert.equal(locked.body.reason, "attempt_outcome_locked");

  // The replay is recorded on the attempt, and no refused report moved a credit.
  const attemptTwo = run.diagnostics.attempts.find((attempt) => attempt.attempt_id === "attempt-2");
  assert.equal(attemptTwo.duplicate_count, 1);
  assert.equal(attemptTwo.outcome, "completed", "a terminal outcome cannot be rewritten");
  assert.equal(run.diagnostics.ledger.charged, 1);
  assert.equal(run.diagnostics.account.balance, 4);
});

// 8 -------------------------------------------------------------------------------------------
test("8. completion settles once, a restart is recorded, and errors are reported honestly", () => {
  const run = runSyntheticLifecycle();

  const settled = stepNamed(run, "attempt 2 after completion");
  assert.equal(settled.body.attempt.billing.reconciliation, "settle");
  assert.equal(settled.body.attempt.billing.settled_credits, 1);
  assert.equal(settled.body.attempt.billing.state, "settled");
  assert.equal(settled.body.attempt.restart_detected, false);

  const restart = stepNamed(run, "same attempt id after an engine restart");
  assert.equal(restart.status, 200);
  assert.equal(restart.body.accepted, true);
  assert.equal(restart.body.attempt.restart_detected, true);
  assert.equal(restart.body.attempt.billing.reconciliation, "none", "a restart never bills twice");
  assert.equal(run.diagnostics.ledger.charged, 1);

  const failed = stepNamed(run, "failed attempt releases the hold");
  assert.equal(failed.body.accepted, true);
  assert.equal(failed.body.attempt.outcome, "failed");
  assert.equal(failed.body.attempt.billing.state, "released");
  assert.equal(failed.body.attempt.billing.reconciliation, "release");
  assert.equal(failed.body.attempt.billing.chargeable, false);

  const partial = stepNamed(run, "partial attempt on a failed job");
  assert.equal(partial.body.attempt.billing.partial, true);
  assert.equal(partial.body.attempt.billing.chargeable, false);
  assert.equal(partial.body.attempt.billing.state, "released");
});

// 9 -------------------------------------------------------------------------------------------
test("9. credits are held while a job runs, settled once on completion and released on failure", () => {
  const run = runSyntheticLifecycle();

  assert.equal(run.diagnostics.account.balance, 4);
  assert.equal(run.diagnostics.account.reserved, 0);
  assert.equal(run.diagnostics.account.available, 4);
  assert.equal(run.diagnostics.account.spent, 1);
  assert.equal(run.diagnostics.ledger.charged, 1);
  assert.equal(run.diagnostics.ledger.held, 0);
  assert.equal(run.diagnostics.jobs.filter((job) => job.charged > 0).length, 1, "one charge across three jobs");

  // A hold is not a charge.
  const world = createSyntheticWorld({ credits: 3 });
  registerJob(world, { id: "job-1", status: "rendering", stage: "render" });
  const hold = simulateReconcile(world, world.jobs.get("job-1"));
  assert.equal(hold.action, "hold");
  assert.equal(hold.ok, true);
  assert.equal(accountState(world.account).balance, 3);
  assert.equal(accountState(world.account).reserved, 1);
  assert.equal(accountState(world.account).available, 2);

  // Repeating the same reconciliation cannot hold twice.
  const again = simulateReconcile(world, world.jobs.get("job-1"));
  assert.equal(again.action, "none");
  assert.equal(again.reason, "hold_active");
  assert.equal(accountState(world.account).reserved, 1);
  assert.equal(world.rows.filter((row) => row.kind === "reserve").length, 1);

  // A customer with no credits cannot start a chargeable job.
  const broke = createSyntheticWorld({ credits: 0 });
  registerJob(broke, { id: "job-1", status: "rendering" });
  const refused = simulateReconcile(broke, broke.jobs.get("job-1"));
  assert.equal(refused.ok, false);
  assert.equal(refused.refused, "insufficient_credits");
});

// 10 ------------------------------------------------------------------------------------------
test("10. operator diagnostics describe the whole lifecycle", () => {
  const run = runSyntheticLifecycle();
  const view = diagnostics(run.world);

  assert.equal(view.contract, CONTRACT_NAME);
  assert.equal(view.steps.length, 12);
  assert.equal(view.attempts.length, 5);
  assert.equal(Object.keys(view.retry_chains).length, 3);

  for (const attempt of view.attempts) {
    assert.ok(attempt.billing, `attempt ${attempt.attempt_id} has no billing state`);
    assert.ok(attempt.completeness, `attempt ${attempt.attempt_id} has no completeness`);
    assert.ok(attempt.cost_basis, `attempt ${attempt.attempt_id} has no cost basis`);
    assert.ok(attempt.reconciliation);
  }

  for (const step of view.steps) {
    assert.ok([200, 403, 404, 409, 422].includes(step.status), `unexpected status ${step.status}`);
    assert.equal(typeof step.accepted === "boolean" || step.status !== 200, true);
  }

  // The same facts the diagnostics page renders for a real attempt.
  assert.deepEqual(
    view.jobs.map((job) => job.status),
    ["completed", "failed", "failed"],
  );
});

// FIX 1 — the retry sequence is authoritative --------------------------------------------------
const T = (n) => `2026-12-29T13:0${n}:00.000Z`;

// A job the worker claimed, with one credit held against it.
function heldWorld() {
  const world = createSyntheticWorld();
  registerJob(world, { id: "job-1", status: "rendering", stage: "render" });
  simulateReconcile(world, world.jobs.get("job-1"));
  return world;
}

const attempt = (world, overrides = {}) =>
  telemetryPayload(world, { jobId: "job-1", attemptId: "attempt-1", startedAt: T(1), completedAt: T(2), ...overrides });

test("11. an attempt number is mandatory, and a malformed one is refused before anything is stored", () => {
  const world = heldWorld();

  const missing = report(world, attempt(world, { attemptId: "a1" }));
  assert.equal(missing.status, 422);
  assert.equal(missing.body.error, "invalid_report");
  assert.ok(missing.body.errors.some((error) => error.code === "attempt_number_required"));

  const zero = report(world, { ...attempt(world, { attemptId: "a2" }), attempt_number: 0 });
  assert.equal(zero.status, 422);
  assert.ok(zero.body.errors.some((error) => error.code === "attempt_number_invalid"));

  const fractional = report(world, { ...attempt(world, { attemptId: "a3" }), attempt_number: 1.5 });
  assert.equal(fractional.status, 422);
  assert.ok(fractional.body.errors.some((error) => error.code === "attempt_number_invalid"));

  assert.equal(world.attempts.length, 0, "a refused report stores nothing");
  assert.equal(accountState(world.account).reserved, 1, "and moves no credit");
});

test("12. a new attempt must take the next number in the job's chain", () => {
  const world = heldWorld();
  const first = report(world, attempt(world, { attemptId: "attempt-1" }));
  assert.equal(first.body.accepted, true);
  assert.equal(first.body.attempt.attempt_number, 1);

  const gap = report(world, attempt(world, { attemptId: "attempt-3", startedAt: T(3), completedAt: T(4) }));
  assert.equal(gap.status, 409);
  assert.equal(gap.body.reason, "attempt_number_out_of_sequence");
  assert.equal(gap.body.expected_attempt_number, 2);

  const reused = report(
    world,
    attempt(world, { attemptId: "attempt-9", attemptNumber: 1, startedAt: T(3), completedAt: T(4) }),
  );
  assert.equal(reused.status, 409);
  assert.equal(reused.body.reason, "attempt_number_in_use");

  const next = report(world, attempt(world, { attemptId: "attempt-2", startedAt: T(3), completedAt: T(4) }));
  assert.equal(next.body.accepted, true);
  assert.equal(next.body.attempt.attempt_number, 2);

  // The refusals left no trace: one attempt per number, in order.
  assert.deepEqual(
    world.attempts.map((stored) => stored.attempt_number),
    [1, 2],
  );
});

test("13. a replay is still recognised, and an attempt keeps the number it was created with", () => {
  const world = heldWorld();
  const payload = attempt(world);
  report(world, payload);

  const replay = report(world, payload);
  assert.equal(replay.status, 200);
  assert.equal(replay.body.accepted, false);
  assert.equal(replay.body.reason, "duplicate_report");
  assert.equal(world.attempts.length, 1);

  const renumbered = report(world, { ...payload, attempt_number: 2, started_at: T(3), completed_at: T(4) });
  assert.equal(renumbered.status, 409);
  assert.equal(renumbered.body.reason, "attempt_number_locked");
  assert.equal(renumbered.body.expected_attempt_number, 1);
});

test("14. concurrent retries cannot both claim one number, and a charge is never doubled", () => {
  const world = heldWorld();
  report(world, attempt(world, { attemptId: "attempt-1" }));

  // Two retries that would have been computed against the same snapshot: the first to be written
  // owns number 2, and the other is refused rather than silently sharing it.
  const winner = report(world, attempt(world, { attemptId: "attempt-2", startedAt: T(3), completedAt: T(4) }));
  const loser = report(world, attempt(world, { attemptId: "attempt-3", attemptNumber: 2, startedAt: T(3), completedAt: T(4) }));
  assert.equal(winner.body.accepted, true);
  assert.equal(loser.status, 409);
  assert.equal(loser.body.reason, "attempt_number_in_use");
  assert.equal(world.attempts.filter((stored) => stored.job_id === "job-1").length, 2);

  // A truly simultaneous pair is closed by a database unique index, which the entity layer does not
  // offer; what the code guarantees regardless is that the money cannot move twice.
  advanceJob(world, "job-1", { status: "completed", progress: 100 });
  assert.equal(simulateReconcile(world, world.jobs.get("job-1")).action, "settle");
  assert.equal(simulateReconcile(world, world.jobs.get("job-1")).action, "none");
  assert.equal(accountState(world.account).spent, 1);
});

test("15. a restarted engine cannot reuse an old attempt or an old number", () => {
  const world = heldWorld();
  report(world, attempt(world, { attemptId: "attempt-1" }));

  // The same attempt id after a restart on a new build is one attempt, marked as a restart.
  const restart = report(
    world,
    attempt(world, { attemptId: "attempt-1", startedAt: T(3), completedAt: T(4), engineVersion: "rust-synthetic-0.2.0" }),
  );
  assert.equal(restart.body.accepted, true);
  assert.equal(restart.body.attempt.restart_detected, true);
  assert.equal(world.attempts.length, 1);

  // A new id reusing number 1 is refused: a restart never resets the chain.
  const reused = report(
    world,
    attempt(world, { attemptId: "attempt-2", attemptNumber: 1, startedAt: T(5), completedAt: T(6) }),
  );
  assert.equal(reused.status, 409);
  assert.equal(reused.body.reason, "attempt_number_in_use");

  const next = report(world, attempt(world, { attemptId: "attempt-2", startedAt: T(5), completedAt: T(6) }));
  assert.equal(next.body.accepted, true);
  assert.equal(next.body.attempt.attempt_number, 2);
});

// FIX 2 — only a verified finished output settles ----------------------------------------------
test("16. a partial outcome cannot settle a completed job", () => {
  const world = heldWorld();
  advanceJob(world, "job-1", { status: "completed", progress: 100 });

  const step = report(world, attempt(world, { outcome: "partial" }));
  assert.equal(step.body.accepted, true);
  assert.equal(step.body.attempt.output_disposition, "partial");
  assert.equal(step.body.attempt.billing.chargeable, false);
  assert.equal(step.body.attempt.billing.settlement_blocked, true);
  assert.equal(step.body.attempt.billing.reconciliation, "release");
  assert.equal(step.body.attempt.billing.state, "released");

  const state = accountState(world.account);
  assert.equal(state.spent, 0, "nothing is billed for a partial run");
  assert.equal(state.reserved, 0, "the hold is released, not stranded");
  assert.equal(state.balance, 5);
});

test("17. an unverified, interrupted or failed output is released, never billed", () => {
  const unverified = heldWorld();
  advanceJob(unverified, "job-1", { status: "completed", progress: 100 });
  const noOutput = report(unverified, {
    ...attempt(unverified),
    output_duration_seconds: { value: null, kind: "unavailable" },
  });
  assert.equal(noOutput.body.attempt.output_disposition, "unverified");
  assert.equal(noOutput.body.attempt.billing.reconciliation, "release");
  assert.equal(accountState(unverified.account).spent, 0);

  const interrupted = heldWorld();
  advanceJob(interrupted, "job-1", { status: "completed", progress: 100 });
  const stopped = report(interrupted, attempt(interrupted, { outcome: "cancelled" }));
  assert.equal(stopped.body.attempt.output_disposition, "interrupted");
  assert.equal(stopped.body.attempt.billing.reconciliation, "release");
  assert.equal(accountState(interrupted.account).spent, 0);

  const failed = heldWorld();
  advanceJob(failed, "job-1", { status: "completed", progress: 100 });
  const broken = report(failed, attempt(failed, { outcome: "failed" }));
  assert.equal(broken.body.attempt.output_disposition, "failed");
  assert.equal(broken.body.attempt.billing.reconciliation, "release");
  assert.equal(accountState(failed.account).spent, 0);
});

test("18. a verified finished output is the only thing that settles a completed job", () => {
  const world = heldWorld();
  advanceJob(world, "job-1", { status: "completed", progress: 100 });

  const step = report(world, attempt(world));
  assert.equal(step.body.attempt.output_disposition, "complete");
  assert.equal(step.body.attempt.billing.chargeable, true);
  assert.equal(step.body.attempt.billing.settlement_blocked, false);
  assert.equal(step.body.attempt.billing.reconciliation, "settle");
  assert.equal(step.body.attempt.billing.settled_credits, 1);
  assert.equal(accountState(world.account).spent, 1);
});

test("19. a settled outcome cannot be changed by a replay or a later report", () => {
  const world = heldWorld();
  advanceJob(world, "job-1", { status: "completed", progress: 100 });
  const settled = attempt(world);
  report(world, settled);
  assert.equal(accountState(world.account).spent, 1);

  const replay = report(world, settled);
  assert.equal(replay.body.reason, "duplicate_report");

  // A new attempt claiming a partial outcome on the settled job changes nothing.
  const partial = report(world, attempt(world, { attemptId: "attempt-2", outcome: "partial", startedAt: T(3), completedAt: T(4) }));
  assert.equal(partial.body.accepted, true);
  assert.equal(partial.body.attempt.billing.reconciliation, "none");
  assert.equal(partial.body.attempt.billing.state, "settled");

  const state = accountState(world.account);
  assert.equal(state.spent, 1, "no second charge");
  assert.equal(state.refunded, 0, "and no refund");
  assert.equal(world.rows.filter((row) => row.kind === "refund").length, 0);
});

// The guarantee no longer rests on the worker: telemetry alone refuses the charge -----------------
test("a partial report on a completed job is not billed, whatever the worker believes", () => {
  const world = heldWorld();

  // The worker marks the delivery complete.
  advanceJob(world, "job-1", { status: "completed", progress: 100 });
  const step = report(world, attempt(world, { outcome: "partial" }));

  assert.equal(step.body.attempt.billing.partial, true);
  assert.equal(step.body.attempt.billing.chargeable, false);
  assert.equal(step.body.attempt.billing.reconciliation, "release");
  assert.equal(accountState(world.account).balance, 5);
});

// Security ------------------------------------------------------------------------------------
test("the engine never receives customer records it does not need", () => {
  const run = runSyntheticLifecycle();
  const accepted = stepNamed(run, "attempt 2 after completion");
  const serialised = JSON.stringify(accepted.body);

  assert.equal(serialised.includes("synthetic@example.invalid"), false);
  assert.equal(serialised.includes("synthetic-customer-1"), false);
  assert.equal(serialised.includes("synthetic-project-1"), false, "the project id is not echoed back");
  assert.equal(serialised.includes("balance"), false);
  assert.equal(serialised.includes("reserved"), false);

  const allowed = new Set(["accepted", "superseded", "attempt", "job_status", "job_retry", "contract"]);
  for (const key of Object.keys(accepted.body)) assert.ok(allowed.has(key), `unexpected field ${key}`);
});

test("no secret appears anywhere in the synthetic path", () => {
  for (const path of ["src/lib/engine/synthetic/scenario.js", "src/lib/engine/ingest.js"]) {
    const text = source(path);
    assert.equal(/ENGINE_TOKEN/.test(text), false, `${path} must not reference the engine secret`);
    assert.equal(/smr_eng_/.test(text), false, `${path} must not contain a token shape`);
    assert.equal(/secrets\.get/.test(text), false, `${path} must not read secrets`);
  }
});

test("the live endpoint still owns authentication and now shares the ingestion decision", () => {
  const route = source("src/routes/api/public-routes/engine.js");

  // Authentication architecture is unchanged.
  assert.match(route, /x-engine-token/);
  assert.match(route, /secrets\.get\("ENGINE_TOKEN"\)/);
  assert.match(route, /function sameSecret/);
  assert.match(route, /engine_token_not_configured/);

  // The decision itself lives in one place, shared with the synthetic run.
  assert.match(route, /validateReport\(/);
  assert.match(route, /engineAuthorised\(/);
  assert.match(route, /evaluateAttempt\(/);
  assert.match(route, /settleRecord\(/);
  assert.match(route, /attemptResponse\(/);
  assert.equal(/storableTelemetry|costSnapshot|attemptBillingView|reportDisposition/.test(route), false);
});

test("worker API v5 is untouched by the engine integration", () => {
  const worker = source("src/routes/api/public-routes/worker.js");
  assert.match(worker, /x-worker-token/);
  assert.match(worker, /WORKER_TOKEN/);
  assert.equal(/ingest|telemetry-contract|ProcessingAttempt/.test(worker), false);
});