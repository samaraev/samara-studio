// Proves the terminal-state rules of the worker API: a failed job never becomes completed,
// cleanup is idempotent, and a finished job is never revived by a late progress, fail or
// complete call.
//
// Run with: node --test tests/worker-lifecycle.test.js

import test from "node:test";
import assert from "node:assert/strict";
import {
  cleanupOutcome,
  completionRefusal,
  failBlock,
  isTerminal,
  progressBlock,
} from "../src/lib/worker/job-lifecycle.js";

const job = (status, overrides = {}) => ({ id: "job", kind: "diagnostic", status, ...overrides });

test("cleanup on a running job completes it and counts once", () => {
  for (const status of ["queued", "downloading", "analysing", "rendering", "uploading", "cleaning"]) {
    const outcome = cleanupOutcome(job(status));
    assert.equal(outcome.changed, true, status);
    assert.equal(outcome.status, "completed", status);
    assert.equal(outcome.countsAsCompleted, true, status);
  }
});

test("cleanup never turns a failed job into a completed one", () => {
  const outcome = cleanupOutcome(job("failed"));
  assert.equal(outcome.status, "failed");
  assert.equal(outcome.changed, false);
  assert.equal(outcome.countsAsCompleted, false);
});

test("cleanup leaves a cancelled job cancelled", () => {
  const outcome = cleanupOutcome(job("cancelled"));
  assert.equal(outcome.status, "cancelled");
  assert.equal(outcome.changed, false);
  assert.equal(outcome.countsAsCompleted, false);
});

test("repeated cleanup counts the job only once", () => {
  let counter = 7;
  let current = job("downloading");

  for (let call = 0; call < 4; call += 1) {
    const outcome = cleanupOutcome(current);
    if (outcome.countsAsCompleted) counter += 1;
    if (outcome.changed) current = job(outcome.status);
  }

  assert.equal(counter, 8);
});

test("cleanup on an already completed job writes nothing", () => {
  const outcome = cleanupOutcome(job("completed"));
  assert.equal(outcome.changed, false);
  assert.equal(outcome.alreadyCompleted, true);
  assert.equal(outcome.countsAsCompleted, false);
});

test("complete is refused for failed and cancelled jobs", () => {
  assert.deepEqual(completionRefusal(job("failed")), { error: "job_closed" });
  assert.deepEqual(completionRefusal(job("cancelled")), { error: "job_closed" });
});

test("complete on a completed job is idempotent", () => {
  assert.deepEqual(completionRefusal(job("completed")), { alreadyCompleted: true });
});

test("complete is allowed while the job is running", () => {
  for (const status of ["downloading", "analysing", "rendering", "uploading", "cleaning"]) {
    assert.equal(completionRefusal(job(status)), null, status);
  }
});

test("progress cannot revive a finished job", () => {
  assert.deepEqual(progressBlock(job("cancelled")), { cancelled: true });
  assert.deepEqual(progressBlock(job("failed")), { closed: true });
  assert.deepEqual(progressBlock(job("completed")), { closed: true });
  assert.equal(progressBlock(job("rendering")), null);
});

test("a late failure report cannot requeue a finished job", () => {
  assert.deepEqual(failBlock(job("completed")), { alreadyCompleted: true });
  assert.deepEqual(failBlock(job("failed")), { closed: true });
  assert.deepEqual(failBlock(job("cancelled")), { closed: true });
  assert.equal(failBlock(job("downloading")), null);
});

test("the diagnostic failure sequence leaves the job failed, never completed", () => {
  // fail {retry:false} then cleanup, exactly as the one-shot worker does.
  let current = job("analysing");
  assert.equal(failBlock(current), null);

  current = job("failed");
  const outcome = cleanupOutcome(current);

  assert.equal(outcome.changed, false);
  assert.equal(outcome.status, "failed");
  assert.equal(outcome.countsAsCompleted, false);
});

test("only completed, failed and cancelled count as terminal", () => {
  assert.equal(isTerminal(job("completed")), true);
  assert.equal(isTerminal(job("failed")), true);
  assert.equal(isTerminal(job("cancelled")), true);
  assert.equal(isTerminal(job("cleaning")), false);
  assert.equal(isTerminal(job("queued")), false);
});