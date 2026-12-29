// Credit reconciliation. Turns a job's real state into at most one credit movement, using the pure
// decision function in billing.js, so running it repeatedly can never charge, release or refund twice.
//
// Called when a job is created (hold), when a job is cancelled (release) and whenever a customer or
// an operator opens a view that shows job state (settle on completion, release on failure).

import { billingDecision } from "@/lib/commerce/billing";
import { chargedCredits, netHeld, refundedCredits } from "@/lib/commerce/credits";
import { holdCredits as holdCost, settlementCredits } from "@/lib/commerce/cost-model";
import {
  placeHold,
  refundCredits,
  releaseHold,
  settleHold,
} from "@/lib/commerce/ledger.server";

function asItems(page) {
  return Array.isArray(page) ? page : page?.items ?? [];
}

// What the engine reports, once it reports it. Absent today, which is why every cost derived from it
// is labelled an estimate.
export function jobUsage(job) {
  return job?.provenance?.usage ?? job?.payload?.usage ?? null;
}

export async function jobLedger(service, userId, jobId) {
  return asItems(
    await service.entities.TokenTransaction.filter(
      { user_id: userId, ref_type: "job", ref_id: jobId },
      { limit: 30 },
    ),
  );
}

export function jobCost({ settings, job, heldCredits = 0 }) {
  return settlementCredits({
    model: settings?.cost_model,
    usage: jobUsage(job),
    flatCredits: settings?.tokens_per_video ?? 1,
    heldCredits,
  });
}

// Why a hold was released instead of settled. Kept next to the ledger write so the customer's
// transaction history explains itself.
const RELEASE_REASONS = {
  partial: "partial output",
  interrupted: "interrupted output",
  failed: "failed output",
  unverified: "final output not confirmed",
  unknown: "outcome not reported",
};

function releaseReason(disposition) {
  return RELEASE_REASONS[disposition] ?? "no verified final output";
}

export async function reconcileJob({ service, settings, job, actorEmail, settlementGate = null }) {
  const userId = job?.created_by_id;
  if (!userId || !job?.id) return { jobId: job?.id ?? "", action: "none", reason: "no_owner" };

  const rows = await jobLedger(service, userId, job.id);
  const held = netHeld(rows);
  const charged = chargedCredits(rows);
  const refunded = refundedCredits(rows);

  const decision = billingDecision({
    jobKind: job.kind,
    jobStatus: job.status,
    hasHold: held > 0,
    hasCharge: charged > 0,
    hasRefund: refunded > 0,
    policy: {
      refundFailed: settings?.refund_failed_jobs !== false,
      refundCancelled: settings?.refund_cancelled_jobs !== false,
    },
  });

  if (decision.action === "none") return { jobId: job.id, action: "none", reason: decision.reason };

  // With charging switched off, nothing may start or complete a charge. Outstanding holds are still
  // released or refunded, so turning enforcement off never strands a customer's credits.
  const enforce = settings?.enforce_token_balance === true;
  if (!enforce && (decision.action === "hold" || decision.action === "settle")) {
    return { jobId: job.id, action: "none", reason: "credits_disabled" };
  }

  // A completed job is not proof of a finished video. When the engine reported a partial, interrupted
  // or unverified outcome, the hold is released instead of settled, so nothing is billed for output
  // that is not the delivered video. A job that already settled is never reached here: the decision
  // above returns `already_charged`, so a later report cannot refund a settled outcome.
  if (decision.action === "settle" && settlementGate && settlementGate.allowed === false) {
    if (!held) return { jobId: job.id, action: "none", reason: settlementGate.reason };
    const result = await releaseHold({
      service,
      userId,
      credits: held,
      refId: job.id,
      note: `Released: ${releaseReason(settlementGate.disposition)}`,
    });
    return {
      jobId: job.id,
      action: "release",
      reason: settlementGate.reason,
      credits: held,
      ok: result.ok === true,
      duplicate: result.duplicate === true,
      refused: result.ok ? "" : result.reason,
    };
  }

  if (decision.action === "hold") {
    const credits = holdCost({
      model: settings?.cost_model,
      flatCredits: settings?.tokens_per_video ?? 1,
    });
    if (!credits) return { jobId: job.id, action: "none", reason: "no_charge_configured" };
    const result = await placeHold({
      service,
      userId,
      credits,
      refId: job.id,
      note: `Held for ${job.kind}`,
      actorEmail,
    });
    return {
      jobId: job.id,
      action: "hold",
      reason: decision.reason,
      credits,
      ok: result.ok === true,
      duplicate: result.duplicate === true,
      refused: result.ok ? "" : result.reason,
      shortfall: result.shortfall ?? 0,
    };
  }

  if (decision.action === "settle") {
    const cost = jobCost({ settings, job, heldCredits: held });
    // Never take more than was held: a measured cost above the hold needs a new hold, not a surprise.
    const credits = Math.min(cost.credits, held);
    if (!credits) return { jobId: job.id, action: "none", reason: "nothing_held" };
    const result = await settleHold({
      service,
      userId,
      credits,
      refId: job.id,
      note: cost.basis === "measured" ? "Finished video (measured usage)" : "Finished video",
    });
    const remainder = held - credits;
    if (result.ok && remainder > 0) {
      await releaseHold({
        service,
        userId,
        credits: remainder,
        refId: job.id,
        note: "Held more than the measured cost",
      });
    }
    return {
      jobId: job.id,
      action: "settle",
      reason: decision.reason,
      credits,
      basis: cost.basis,
      ok: result.ok === true,
      duplicate: result.duplicate === true,
      refused: result.ok ? "" : result.reason,
    };
  }

  if (decision.action === "release") {
    const result = await releaseHold({
      service,
      userId,
      credits: held,
      refId: job.id,
      note: decision.reason === "job_cancelled" ? "Cancelled before completion" : "Processing failed",
    });
    return {
      jobId: job.id,
      action: "release",
      reason: decision.reason,
      credits: held,
      ok: result.ok === true,
      duplicate: result.duplicate === true,
      refused: result.ok ? "" : result.reason,
    };
  }

  const result = await refundCredits({
    service,
    userId,
    credits: charged,
    refId: job.id,
    note: decision.reason === "job_cancelled" ? "Refund after cancellation" : "Refund after failure",
    actorEmail,
  });
  return {
    jobId: job.id,
    action: "refund",
    reason: decision.reason,
    credits: charged,
    ok: result.ok === true,
    duplicate: result.duplicate === true,
    refused: result.ok ? "" : result.reason,
  };
}

export async function reconcileJobs({ service, settings, jobs = [], actorEmail }) {
  const actions = [];
  for (const job of jobs) {
    const result = await reconcileJob({ service, settings, job, actorEmail });
    if (result.action !== "none" || ["refused", "insufficient_credits"].includes(result.reason)) {
      actions.push(result);
    }
  }
  return {
    checked: jobs.length,
    settled: actions.filter((row) => row.action === "settle" && row.ok).length,
    released: actions.filter((row) => row.action === "release" && row.ok).length,
    refunded: actions.filter((row) => row.action === "refund" && row.ok).length,
    held: actions.filter((row) => row.action === "hold" && row.ok).length,
    refused: actions.filter((row) => row.action !== "none" && !row.ok).length,
    actions,
  };
}

// Reconcile only the jobs a view is already showing, so a page load never scans the whole table.
export async function reconcileUserJobs({ service, settings, jobs = [], actorEmail }) {
  if (!jobs.length) return { checked: 0, settled: 0, released: 0, refunded: 0, held: 0, refused: 0, actions: [] };
  return reconcileJobs({ service, settings, jobs, actorEmail });
}