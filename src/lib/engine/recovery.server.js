// Recovery sweep for accepted attempts that never finished reconciling.
//
// It runs the same reconciliation the endpoint runs, from the same stored verdict, so it cannot
// invent a charge: every ledger movement is keyed by the job, and a movement already made comes back
// as a duplicate instead of a second one. That is what makes the sweep safe to run on a schedule, on
// every operator dashboard load, and by hand.
//
// What it will never do: write a ledger row directly, rewrite a settled or released movement, change
// a job's lifecycle, or touch worker API v5.

import { DEFAULT_STALE_MS, recoveryPlan } from "./recovery.js";
import { settleRecord } from "./ingest.js";
import { jobLedger, reconcileJob } from "@/lib/commerce/reconcile.server.js";

function asItems(page) {
  return Array.isArray(page) ? page : page?.items ?? [];
}

async function loadJobs(service, jobIds) {
  const jobs = {};
  const unavailable = [];
  for (const jobId of jobIds) {
    try {
      const job = await service.entities.RenderJob.get(jobId);
      if (job) jobs[jobId] = job;
    } catch (error) {
      // A 404 means the job is gone (an orphan attempt). Anything else is a read failure, and a read
      // failure must never be mistaken for a missing job: the attempt is left exactly as it is.
      if (error?.status === 404) continue;
      unavailable.push(jobId);
    }
  }
  return { jobs, unavailable };
}

async function loadLedger(service, jobIds) {
  const ledger = {};
  if (!jobIds.length) return ledger;
  const rows = asItems(
    await service.entities.TokenTransaction.filter(
      { ref_type: "job", ref_id: { $in: jobIds.slice(0, 40) } },
      { limit: 200 },
    ),
  );
  for (const row of rows) {
    ledger[row.ref_id] = [...(ledger[row.ref_id] ?? []), row];
  }
  return ledger;
}

export async function recoverAttempts({
  service,
  settings = {},
  jobIds = null,
  now = Date.now(),
  staleMs = DEFAULT_STALE_MS,
  limit = 25,
  actorEmail = "recovery",
} = {}) {
  const accepted = asItems(
    await service.entities.ProcessingAttempt.filter({ status: "accepted" }, { sort: "received_at", limit: 60 }),
  );
  const scoped = jobIds ? accepted.filter((attempt) => jobIds.includes(attempt.job_id)) : accepted;
  // Steady state has nothing pending, and then the sweep reads nothing else: this is what keeps the
  // operator screen's poll cheap.
  const pending = scoped.filter((attempt) => attempt?.billing?.reconciled !== true);
  if (!pending.length) {
    const empty = recoveryPlan({ attempts: [], settings, now, staleMs });
    return { counts: empty.counts, holds: [], conflicts: [], applied: [], executed: 0, unavailable: [], stale_ms: staleMs };
  }

  const pendingJobs = [...new Set(pending.map((attempt) => attempt.job_id).filter(Boolean))].slice(0, 20);
  // Only the jobs that have something pending, and every accepted attempt on them: a conflict is a
  // fact about the whole slot, not only about the rows that still need billing.
  const relevant = scoped.filter((attempt) => pendingJobs.includes(attempt.job_id));
  const [{ jobs, unavailable }, ledger] = await Promise.all([
    loadJobs(service, pendingJobs),
    loadLedger(service, pendingJobs),
  ]);

  // A job we could not read is left exactly as it is. Treating a read failure as a missing job would
  // retire a live attempt, so those attempts are dropped from the plan instead.
  const plan = recoveryPlan({
    attempts: relevant.filter((attempt) => !unavailable.includes(attempt.job_id)),
    jobs,
    ledger,
    settings,
    now,
    staleMs,
  });
  const applied = [];

  // 1. A conflict left by a crash is resolved with the same order the endpoint uses.
  for (const conflict of plan.conflicts) {
    if (conflict.blocked) {
      applied.push({
        kind: "slot_conflict_blocked",
        job_id: conflict.job_id,
        attempt_number: conflict.attempt_number,
        reason: conflict.reason,
      });
      continue;
    }
    for (const loser of conflict.losers) {
      try {
        await service.entities.ProcessingAttempt.update(loser.id, {
          status: "rejected",
          note: `Recovered: attempt number ${conflict.attempt_number} belongs to ${conflict.winner_attempt_id}.`,
          billing: {
            ...(loser.billing ?? {}),
            reconciled: true,
            reconciled_at: new Date(now).toISOString(),
            recovery: "slot_conflict",
          },
        });
        applied.push({ kind: "slot_loser", job_id: conflict.job_id, attempt_id: loser.attempt_id });
      } catch (error) {
        applied.push({ kind: "failed", job_id: conflict.job_id, attempt_id: loser.attempt_id, reason: error?.message ?? "write_failed" });
      }
    }
  }

  // 2. Each remaining attempt is finished the way the endpoint would have finished it.
  for (const action of plan.actions.slice(0, limit)) {
    const attempt = scoped.find((row) => row.id === action.record_id);
    if (!attempt) continue;

    if (action.kind === "reconcile") {
      const job = jobs[action.job_id];
      try {
        const reconciliation = await reconcileJob({
          service,
          settings,
          job,
          actorEmail,
          settlementGate: action.gate,
        });
        const ledgerAfter = await jobLedger(service, job.created_by_id, job.id);
        const record = settleRecord({
          record: attempt,
          report: null,
          job,
          ledger: {},
          reconciliation,
          ledgerAfter,
        });
        await service.entities.ProcessingAttempt.update(attempt.id, {
          billing: {
            ...record.billing,
            reconciled: true,
            reconciled_at: new Date(now).toISOString(),
            recovery: reconciliation?.action ?? "none",
          },
        });
        applied.push({
          kind: "reconcile",
          job_id: action.job_id,
          attempt_id: attempt.attempt_id,
          action: reconciliation?.action ?? "none",
          reason: reconciliation?.reason ?? "",
          credits: reconciliation?.credits ?? 0,
          duplicate: reconciliation?.duplicate === true,
        });
      } catch (error) {
        applied.push({
          kind: "failed",
          job_id: action.job_id,
          attempt_id: attempt.attempt_id,
          reason: error?.message ?? "reconcile_failed",
        });
      }
      continue;
    }

    if (action.kind === "not_billable" || action.kind === "orphan_job") {
      try {
        await service.entities.ProcessingAttempt.update(attempt.id, {
          // An orphan's number must not stay reserved, so the record leaves the retry chain.
          ...(action.kind === "orphan_job" ? { status: "rejected" } : {}),
          billing: {
            ...(attempt.billing ?? {}),
            reconciled: true,
            reconciled_at: new Date(now).toISOString(),
            recovery: action.reason,
          },
        });
        applied.push({ kind: action.kind, job_id: action.job_id, attempt_id: attempt.attempt_id, reason: action.reason });
      } catch (error) {
        applied.push({ kind: "failed", job_id: action.job_id, attempt_id: attempt.attempt_id, reason: error?.message ?? "write_failed" });
      }
    }
  }

  return {
    counts: plan.counts,
    holds: plan.holds.filter((hold) => hold.held > 0 || hold.stale).slice(0, 12),
    conflicts: plan.conflicts.map((conflict) => ({
      job_id: conflict.job_id,
      attempt_number: conflict.attempt_number,
      winner_attempt_id: conflict.winner_attempt_id,
      losers: conflict.losers.length,
      blocked: conflict.blocked,
      reason: conflict.reason,
    })),
    applied,
    executed: applied.length,
    unavailable,
    stale_ms: staleMs,
  };
}