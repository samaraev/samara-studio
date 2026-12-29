// Recovery planning for accepted attempts, as a pure decision.
//
// The billing window is: create the attempt record, reconcile the job, write the billing back. A
// process that dies between those steps leaves an accepted attempt whose ledger movement may or may
// not have happened. The ledger itself is the authority — every movement carries an idempotency key
// derived from the job — so recovery re-runs the same reconciliation instead of inventing a second
// lifecycle, and a re-run can only ever find the movement already made.
//
// This module decides what recovery would do; recovery.server.js performs it. Keeping the decision
// pure is what lets the synthetic harness prove the rules without a database.

import { CHARGEABLE_KINDS, evidenceGate } from "./ingest.js";
import { arbitrateAttemptSlot } from "./attempt-slot.js";
import { netHeld } from "../commerce/credits.js";

// The job statuses in which reconciliation is allowed to move credits at all. Everything else is
// still running, so its hold is expected and only its age matters.
export const SETTLEABLE_JOB_STATUSES = ["completed", "failed", "cancelled"];

// How long an unreconciled attempt may sit before its hold is reported as stale. Ten minutes is far
// longer than a reconciliation takes, so a stale hold means a crash, not a slow request.
export const DEFAULT_STALE_MS = 10 * 60 * 1000;

function timeOf(value) {
  const parsed = value ? new Date(value).getTime() : NaN;
  return Number.isFinite(parsed) ? parsed : 0;
}

export function attemptReconciled(attempt) {
  return attempt?.billing?.reconciled === true;
}

export function attemptSettled(attempt) {
  const billing = attempt?.billing ?? {};
  return (
    Number(billing.charged ?? 0) > 0 ||
    billing.state === "settled" ||
    billing.state === "settled_then_refunded"
  );
}

// The gate recovery uses is rebuilt from the verdict stored on the attempt, under the policy in force
// now: an operator who switched the policy after ingestion gets the policy they chose, but never a
// different verdict about the file. Storage is not probed again, so recovery costs no network call and
// cannot upgrade an unverified output.
export function recoveryGate({ attempt, settings }) {
  const stored = attempt?.evidence ?? {};
  return evidenceGate({
    ...stored,
    policy: settings?.output_verification === "job_status" ? "job_status" : "required",
  });
}

// Two accepted records can hold the same number only if the loser's mark-rejected write was lost. The
// same total order the endpoint uses decides the winner, so a re-run reaches the same answer.
export function planSlotConflicts({ attempts = [] } = {}) {
  const bySlot = new Map();
  for (const attempt of attempts) {
    if (!attempt || attempt.status === "rejected") continue;
    const number = Number(attempt.attempt_number);
    if (!Number.isInteger(number) || number < 1) continue;
    const key = `${attempt.job_id}::${number}`;
    if (!bySlot.has(key)) bySlot.set(key, []);
    bySlot.get(key).push(attempt);
  }

  const conflicts = [];
  for (const group of bySlot.values()) {
    if (group.length < 2) continue;
    const verdict = arbitrateAttemptSlot({ candidates: group, mineId: "" });
    // A settled record is never rewritten. If a settlement is inside the conflict, the conflict is
    // reported for the operator instead of resolved automatically.
    const settled = group.filter(attemptSettled);
    conflicts.push({
      key: `${group[0].job_id}::${Number(group[0].attempt_number)}`,
      job_id: group[0].job_id,
      attempt_number: Number(group[0].attempt_number),
      winner_id: verdict.winner?.id ?? null,
      winner_attempt_id: verdict.winner?.attempt_id ?? null,
      losers: verdict.losers,
      blocked: settled.length > 0,
      reason: settled.length ? "settled_attempt_in_conflict" : "duplicate_attempt_number",
    });
  }
  return conflicts;
}

// `jobs` maps job id to the job record (missing means the job is gone), `ledger` maps job id to its
// ledger rows. Returns what recovery should do for each attempt, plus the hold visibility the
// operator needs.
export function recoveryPlan({
  attempts = [],
  jobs = {},
  ledger = {},
  settings = {},
  now = Date.now(),
  staleMs = DEFAULT_STALE_MS,
} = {}) {
  const accepted = attempts.filter((attempt) => attempt && attempt.status !== "rejected");
  const conflicts = planSlotConflicts({ attempts: accepted });
  // A loser is resolved by the conflict pass; it must not also reconcile.
  const contested = new Set(
    conflicts.filter((conflict) => !conflict.blocked).flatMap((conflict) => conflict.losers.map((loser) => loser.id)),
  );

  const actions = [];
  const holds = new Map();

  for (const attempt of accepted) {
    const jobId = attempt.job_id ?? "";
    const job = jobs[jobId] ?? null;
    const rows = ledger[jobId] ?? [];
    const age = Math.max(0, now - timeOf(attempt.received_at));
    const held = netHeld(rows);

    const hold = holds.get(jobId) ?? { job_id: jobId, status: job?.status ?? null, held, oldest_ms: age, attempts: 0 };
    hold.attempts += 1;
    hold.oldest_ms = Math.max(hold.oldest_ms, age);
    holds.set(jobId, hold);
    holds.set(jobId, hold);

    const base = {
      job_id: jobId,
      record_id: attempt.id,
      attempt_id: attempt.attempt_id,
      attempt_number: Number(attempt.attempt_number) || null,
      age_ms: age,
      held,
      gate: null,
      reason: "",
      kind: "none",
    };

    if (contested.has(attempt.id)) {
      actions.push({ ...base, kind: "slot_loser", reason: "duplicate_attempt_number" });
      continue;
    }
    if (attemptReconciled(attempt)) {
      actions.push({ ...base, kind: "none", reason: "already_reconciled" });
      continue;
    }
    if (!job) {
      // The job row is gone: nothing can settle, and the number must not stay reserved forever.
      actions.push({ ...base, kind: "orphan_job", reason: "job_missing" });
      continue;
    }
    if (!CHARGEABLE_KINDS.includes(job.kind) || !job.created_by_id) {
      actions.push({ ...base, kind: "not_billable", reason: "not_chargeable" });
      continue;
    }
    if (!SETTLEABLE_JOB_STATUSES.includes(job.status)) {
      actions.push({ ...base, kind: "awaiting_job", reason: "job_still_active" });
      continue;
    }
    const gate = recoveryGate({ attempt, settings });
    actions.push({ ...base, kind: "reconcile", gate, reason: gate.allowed ? "gate_open" : gate.reason });
  }

  // Holds that are still reserved after every attempt that could have moved them has been handled.
  const holdRows = [...holds.values()].map((hold) => ({
    ...hold,
    stale: hold.held > 0 && hold.oldest_ms > staleMs,
    awaiting: actions.some(
      (action) => action.job_id === hold.job_id && ["awaiting_job", "reconcile"].includes(action.kind),
    ),
  }));

  const counts = {
    checked: accepted.length,
    reconcile: actions.filter((action) => action.kind === "reconcile").length,
    awaiting_job: actions.filter((action) => action.kind === "awaiting_job").length,
    orphan_job: actions.filter((action) => action.kind === "orphan_job").length,
    not_billable: actions.filter((action) => action.kind === "not_billable").length,
    already_reconciled: actions.filter((action) => action.reason === "already_reconciled").length,
    slot_conflicts: conflicts.length,
    blocked_conflicts: conflicts.filter((conflict) => conflict.blocked).length,
    stale_holds: holdRows.filter((hold) => hold.stale).length,
    reserved_credits: holdRows.reduce((sum, hold) => sum + (hold.held > 0 ? hold.held : 0), 0),
  };

  return { actions, conflicts, holds: holdRows, counts, stale_ms: staleMs };
}