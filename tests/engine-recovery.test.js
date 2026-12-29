// Crash recovery for accepted attempts, through the modules the sweep runs.
//
// The window is: write the attempt, reconcile the job, write the billing back. A process that dies in
// the middle leaves an attempt nobody finished. These tests put the synthetic world into that exact
// state, then run the same recovery plan and reconciliation the live sweep runs, and check that the
// ledger can only ever move once.
//
// "Restart" here means a fresh recovery call over the records left on disk: recovery holds no state
// between runs, so the second call is the restart. Everything is synthetic — an in-memory bucket and
// an in-memory ledger — and proves the rules, not a real Rust client or a real database.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  acceptAttemptOnly,
  advanceJob,
  createSyntheticWorld,
  recoverSynthetic,
  registerJob,
  report,
  simulateReconcile,
  storeOutput,
  telemetryPayload,
} from "../src/lib/engine/synthetic/scenario.js";
import { accountState } from "../src/lib/commerce/credits.js";
import { expectedAttemptNumber } from "../src/lib/engine/attempts.js";
import { DEFAULT_STALE_MS, recoveryPlan } from "../src/lib/engine/recovery.js";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const T = (n) => `2026-12-29T14:0${n}:00.000Z`;
const MINUTE = 60 * 1000;

function heldJob({ status = "rendering" } = {}) {
  const world = createSyntheticWorld();
  registerJob(world, { id: "job-1", status, stage: "render" });
  if (status === "rendering") simulateReconcile(world, world.jobs.get("job-1"));
  return world;
}

// The state a crash between "attempt written" and "billing written" leaves behind.
function crashedWorld({ completed = true, patch = {} } = {}) {
  const world = heldJob();
  if (completed) advanceJob(world, "job-1", { status: "completed", progress: 100 });
  const step = acceptAttemptOnly(
    world,
    telemetryPayload(world, { jobId: "job-1", attemptId: "attempt-1", startedAt: T(1), completedAt: T(2), ...patch }),
  );
  assert.equal(step.status, 202, "the attempt was accepted");
  return world;
}

const spendRows = (world) => world.rows.filter((row) => row.kind === "spend");
const releaseRows = (world) => world.rows.filter((row) => row.kind === "release");
const reconcileActions = (applied) => applied.filter((entry) => entry.kind === "reconcile");

// 1 — crash after acceptance -------------------------------------------------------------------

test("R1. an attempt accepted just before a crash is settled by recovery, exactly once", () => {
  const world = crashedWorld();
  const attempt = world.attempts[0];
  assert.equal(attempt.status, "accepted");
  assert.notEqual(attempt.billing?.reconciled, true, "the crash left billing unwritten");
  assert.equal(accountState(world.account).reserved, 1, "the hold is still there");
  assert.equal(accountState(world.account).spent, 0);

  const { applied, plan } = recoverSynthetic(world);
  assert.equal(plan.counts.reconcile, 1);
  assert.equal(reconcileActions(applied)[0].action, "settle");
  assert.equal(accountState(world.account).spent, 1);
  assert.equal(accountState(world.account).reserved, 0);
  assert.equal(world.attempts[0].billing.reconciled, true);
  assert.equal(world.attempts[0].billing.recovery, "settle");
});

test("R2. a crash after the ledger moved but before the billing write-back settles nothing twice", () => {
  const world = heldJob();
  advanceJob(world, "job-1", { status: "completed", progress: 100 });
  const step = acceptAttemptOnly(
    world,
    telemetryPayload(world, { jobId: "job-1", attemptId: "attempt-1", startedAt: T(1), completedAt: T(2) }),
  );
  // The reconciliation ran and the process died before the attempt was updated.
  simulateReconcile(world, step.job, step.evaluation.settlementGate);
  assert.equal(accountState(world.account).spent, 1);
  assert.notEqual(world.attempts[0].billing?.reconciled, true);

  const { applied } = recoverSynthetic(world);
  const action = reconcileActions(applied)[0];
  // The ledger already settled, so there is nothing left to move: the sweep records what happened.
  assert.equal(action.action, "none");
  assert.equal(spendRows(world).length, 1, "one spend row, not two");
  assert.equal(accountState(world.account).spent, 1);
  assert.equal(world.attempts[0].billing.reconciled, true);
  assert.equal(world.attempts[0].billing.charged, 1, "the attempt now reflects the ledger");
});

test("R3. recovery is idempotent across restarts", () => {
  const world = crashedWorld();
  recoverSynthetic(world);
  const rowsAfterFirst = world.rows.length;
  const spentAfterFirst = accountState(world.account).spent;

  // A second sweep, as after a restart, finds every attempt already reconciled.
  const second = recoverSynthetic(world);
  assert.equal(reconcileActions(second.applied).length, 0);
  assert.equal(second.plan.counts.already_reconciled, 1);
  assert.equal(world.rows.length, rowsAfterFirst);
  assert.equal(accountState(world.account).spent, spentAfterFirst);
  assert.equal(world.attempts.length, 1, "no duplicate attempt was created");
});

test("R4. a release is never written twice and never turned into a charge", () => {
  const world = crashedWorld({ patch: { probeOk: false } });
  recoverSynthetic(world);
  assert.equal(releaseRows(world).length, 1);
  assert.equal(accountState(world.account).reserved, 0);
  assert.equal(accountState(world.account).spent, 0);

  const second = recoverSynthetic(world);
  assert.equal(reconcileActions(second.applied).length, 0);
  assert.equal(releaseRows(world).length, 1, "no second release");

  // Output appearing afterwards cannot reopen a closed job's billing.
  storeOutput(world, "job-1");
  const third = recoverSynthetic(world);
  assert.equal(reconcileActions(third.applied).length, 0);
  assert.equal(accountState(world.account).spent, 0);
});

test("R5. recovery after a failed storage verification releases, and does not resurrect the charge", () => {
  const world = crashedWorld();
  // The object was never really there: the probe and the bucket both fail now.
  delete world.storage["outputs/job-1.mp4"];
  const { applied } = recoverSynthetic(world);
  // The stored verdict was taken at ingestion, when the object existed, so recovery keeps it: it
  // never re-probes and never upgrades a verdict. The charge stands on the evidence recorded then.
  assert.equal(reconcileActions(applied)[0].action, "settle");
  assert.equal(accountState(world.account).spent, 1);

  // The reverse case: the verdict recorded at ingestion was unverified, so recovery releases even
  // though the bucket would answer differently today.
  const blocked = heldJob();
  advanceJob(blocked, "job-1", { status: "completed", progress: 100 });
  blocked.storageConfigured = false;
  acceptAttemptOnly(
    blocked,
    telemetryPayload(blocked, { jobId: "job-1", attemptId: "attempt-1", startedAt: T(1), completedAt: T(2) }),
  );
  blocked.storageConfigured = true;
  storeOutput(blocked, "job-1");
  const released = recoverSynthetic(blocked);
  assert.equal(reconcileActions(released.applied)[0].action, "release");
  assert.equal(accountState(blocked.account).spent, 0);
  assert.equal(accountState(blocked.account).reserved, 0);
});

// 2 — abandoned attempts and the retry chain ----------------------------------------------------

test("R6. an abandoned attempt does not block a valid retry", () => {
  const world = crashedWorld();
  assert.equal(expectedAttemptNumber(world.attempts), 2);

  const retry = report(
    world,
    telemetryPayload(world, { jobId: "job-1", attemptId: "attempt-2", attemptNumber: 2, startedAt: T(3), completedAt: T(4) }),
  );
  assert.equal(retry.status, 200);
  assert.equal(retry.body.accepted, true);
  assert.equal(retry.body.attempt.attempt_number, 2);
  assert.equal(expectedAttemptNumber(world.attempts), 3);
  assert.equal(accountState(world.account).spent, 1, "one finished video, one charge");
});

test("R7. an attempt whose job no longer exists is retired and frees its number", () => {
  const world = crashedWorld({ completed: false });
  world.jobs.delete("job-1");

  const { applied, plan } = recoverSynthetic(world);
  assert.equal(plan.counts.orphan_job, 1);
  assert.equal(applied.find((entry) => entry.kind === "orphan_job").attempt_id, "attempt-1");
  assert.equal(world.attempts[0].status, "rejected", "an orphan never holds a retry number");
  assert.equal(world.attempts[0].billing.reconciled, true);
  assert.equal(expectedAttemptNumber(world.attempts), 1);
  assert.equal(accountState(world.account).reserved, 1, "the hold is untouched by an orphan sweep");
});

// 3 — duplicate slots left by a crash -----------------------------------------------------------

test("R8. a duplicate attempt number left by a crash is resolved to one accepted record", () => {
  const world = heldJob();
  advanceJob(world, "job-1", { status: "completed", progress: 100 });
  // Both requests read the chain before either write, so both were accepted; the loser's rejection
  // write is what the crash lost.
  const first = acceptAttemptOnly(
    world,
    telemetryPayload(world, { jobId: "job-1", attemptId: "attempt-1", attemptNumber: 1, startedAt: T(1), completedAt: T(2) }),
  );
  acceptAttemptOnly(
    world,
    telemetryPayload(world, { jobId: "job-1", attemptId: "attempt-2", attemptNumber: 1, startedAt: T(1), completedAt: T(2) }),
    { chain: [] },
  );
  assert.equal(world.attempts.filter((attempt) => attempt.status === "accepted").length, 2);
  assert.equal(first.status, 202);

  const { applied } = recoverSynthetic(world);
  const accepted = world.attempts.filter((attempt) => attempt.status === "accepted");
  const rejected = world.attempts.filter((attempt) => attempt.status === "rejected");
  assert.equal(accepted.length, 1, "one owner of the number");
  assert.equal(rejected.length, 1);
  assert.match(rejected[0].note, /Recovered: attempt number 1/);
  assert.ok(applied.some((entry) => entry.kind === "slot_loser"));
  assert.equal(spendRows(world).length, 1, "the job is billed once");
  assert.equal(accountState(world.account).spent, 1);
  assert.equal(expectedAttemptNumber(world.attempts), 2);
});

test("R9. a conflict that already settled is reported, never rewritten", () => {
  const world = heldJob();
  advanceJob(world, "job-1", { status: "completed", progress: 100 });
  acceptAttemptOnly(
    world,
    telemetryPayload(world, { jobId: "job-1", attemptId: "attempt-1", attemptNumber: 1, startedAt: T(1), completedAt: T(2) }),
  );
  // The first record settled before the second appeared.
  simulateReconcile(world, world.jobs.get("job-1"), { allowed: true, disposition: "complete", reason: "output_verified" });
  world.attempts[0].billing = { ...world.attempts[0].billing, charged: 1, state: "settled" };
  acceptAttemptOnly(
    world,
    telemetryPayload(world, { jobId: "job-1", attemptId: "attempt-2", attemptNumber: 1, startedAt: T(1), completedAt: T(2) }),
    { chain: [] },
  );

  const { applied } = recoverSynthetic(world);
  assert.ok(applied.some((entry) => entry.kind === "slot_conflict_blocked"));
  assert.equal(world.attempts.filter((attempt) => attempt.status === "accepted").length, 2, "nothing was rewritten");
  assert.equal(world.attempts[0].billing.charged, 1);
  assert.equal(spendRows(world).length, 1);
});

// 4 — holds that would otherwise be reserved indefinitely ---------------------------------------

test("R10. a hold on an active job is visible as stale, and is released when the job ends", () => {
  const world = crashedWorld({ completed: false });
  const later = world.clock + 30 * MINUTE;

  const early = recoverSynthetic(world, { now: later });
  assert.equal(reconcileActions(early.applied).length, 0, "an active job settles nothing");
  assert.equal(early.plan.counts.stale_holds, 1);
  assert.equal(early.plan.counts.reserved_credits, 1);
  assert.equal(early.plan.holds[0].stale, true);
  assert.equal(accountState(world.account).reserved, 1, "still held, but now visible");

  advanceJob(world, "job-1", { status: "failed", error: "Synthetic failure." });
  const settled = recoverSynthetic(world, { now: later });
  assert.equal(reconcileActions(settled.applied)[0].action, "release");
  assert.equal(accountState(world.account).reserved, 0, "no indefinite reservation");
  assert.equal(accountState(world.account).spent, 0);
  assert.equal(releaseRows(world).length, 1);
});

test("R11. a hold that is young is not reported as stale", () => {
  const world = crashedWorld({ completed: false });
  const plan = recoveryPlan({
    attempts: world.attempts,
    jobs: Object.fromEntries(world.jobs),
    ledger: { "job-1": world.rows },
    settings: world.settings,
    now: world.clock + 1000,
    staleMs: DEFAULT_STALE_MS,
  });
  assert.equal(plan.counts.stale_holds, 0);
  assert.equal(plan.holds[0].stale, false);
});

test("R12. an unreconciled attempt on a non-chargeable job is closed without touching credits", () => {
  const world = createSyntheticWorld();
  registerJob(world, { id: "job-diag", kind: "diagnostic", status: "completed" });
  acceptAttemptOnly(
    world,
    telemetryPayload(world, { jobId: "job-diag", attemptId: "attempt-1", startedAt: T(1), completedAt: T(2) }),
  );

  const { applied, plan } = recoverSynthetic(world);
  assert.equal(plan.counts.not_billable, 1);
  assert.ok(applied.some((entry) => entry.kind === "not_billable"));
  assert.equal(world.attempts[0].billing.reconciled, true);
  assert.equal(world.rows.length, 0, "no ledger row for a free operation");
});

// 5 — what the sweep is allowed to be ------------------------------------------------------------

test("R13. the sweep never writes a job, a project or a ledger row of its own", () => {
  const sweep = source("src/lib/engine/recovery.server.js");
  assert.equal(/RenderJob\.(update|create|delete)/.test(sweep), false);
  assert.equal(/Project\.(update|create|delete)/.test(sweep), false);
  assert.equal(/TokenTransaction\.(create|update|delete)/.test(sweep), false);
  // It reuses the one reconciliation the rest of the app uses.
  assert.match(sweep, /reconcileJob/);
  assert.match(sweep, /settleRecord/);

  const route = source("src/routes/api/public-routes/engine.js");
  assert.equal(/RenderJob\.(update|create|delete)/.test(route), false, "worker API v5 still owns the lifecycle");

  const operator = source("src/lib/engine-recovery-fns.js");
  assert.match(operator, /!isOwner\(context\.user\)/, "the manual sweep is owner-only");
  assert.match(operator, /recoverAttempts/);
});

test("R14. recovery is wired into the operator dashboard, not into the engine API", () => {
  const overview = source("src/lib/server-fns.js");
  assert.match(overview, /recoverAttempts/);

  const route = source("src/routes/api/public-routes/engine.js");
  assert.equal(/recoverAttempts/.test(route), false, "an engine request never triggers a sweep");
});