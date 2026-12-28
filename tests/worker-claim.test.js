// Proves that a kind-restricted claim cannot take a job of another kind, and that the
// unrestricted claim keeps its priority-then-FIFO behaviour.
//
// Run with: node --test tests/worker-claim.test.js

import test from "node:test";
import assert from "node:assert/strict";
import { claimFilter, normalizeJobKind, selectClaimCandidate } from "../src/lib/worker/claim-queue.js";

const job = (overrides = {}) => ({
  id: "job",
  status: "queued",
  engine: "production",
  kind: "ai_edit",
  priority: 0,
  created_date: "2026-12-28T19:00:00.000Z",
  ...overrides,
});

test("a diagnostic claim never takes a higher-priority ai_edit job", () => {
  const jobs = [
    job({ id: "ai-edit", kind: "ai_edit", priority: 90, created_date: "2026-12-28T18:00:00.000Z" }),
    job({ id: "diagnostic", kind: "diagnostic", priority: 0, created_date: "2026-12-28T19:30:00.000Z" }),
  ];

  assert.equal(selectClaimCandidate(jobs, "diagnostic").id, "diagnostic");
  assert.equal(claimFilter("diagnostic").kind, "diagnostic");
  assert.equal(claimFilter("diagnostic").status, "queued");
});

test("a diagnostic claim with no diagnostic queued yields queue_empty", () => {
  const jobs = [
    job({ id: "ai-edit", kind: "ai_edit", priority: 99 }),
    job({ id: "render", kind: "final_render", priority: 50 }),
  ];

  assert.equal(selectClaimCandidate(jobs, "diagnostic"), null);
});

test("a final_render claim never takes a diagnostic job", () => {
  const jobs = [
    job({ id: "diagnostic", kind: "diagnostic", priority: 100 }),
    job({ id: "render", kind: "final_render", priority: 1 }),
  ];

  assert.equal(selectClaimCandidate(jobs, "final_render").id, "render");
});

test("omitting job_kind keeps priority then FIFO ordering across every kind", () => {
  const jobs = [
    job({ id: "low", kind: "diagnostic", priority: 0, created_date: "2026-12-28T18:00:00.000Z" }),
    job({ id: "tie-newer", kind: "final_render", priority: 10, created_date: "2026-12-28T19:00:00.000Z" }),
    job({ id: "tie-older", kind: "ai_edit", priority: 10, created_date: "2026-12-28T08:00:00.000Z" }),
  ];

  assert.equal(selectClaimCandidate(jobs, null).id, "tie-older");
  assert.equal(claimFilter(null).kind, undefined);
  assert.equal(claimFilter(undefined).kind, undefined);
});

test("only queued production jobs are claimable", () => {
  const jobs = [
    job({ id: "leased", status: "downloading" }),
    job({ id: "test-engine", engine: "test" }),
    job({ id: "ready" }),
  ];

  assert.equal(selectClaimCandidate(jobs, null).id, "ready");
  assert.equal(selectClaimCandidate([], null), null);
});

test("job_kind normalisation rejects unknown values instead of matching nothing", () => {
  assert.deepEqual(normalizeJobKind(undefined), { kind: null });
  assert.deepEqual(normalizeJobKind(null), { kind: null });
  assert.deepEqual(normalizeJobKind("   "), { kind: null });
  assert.deepEqual(normalizeJobKind(" diagnostic "), { kind: "diagnostic" });
  assert.equal(normalizeJobKind("render").error, "render");
});