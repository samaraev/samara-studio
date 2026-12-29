// Engine attempt ingestion, as a pure decision.
//
// The route authenticates the caller and does the database work; this module decides what a report
// means. Keeping the decision here means the synthetic integration harness drives exactly the code
// the live endpoint runs, so a passing harness is evidence about the real path and not about a copy.

import { CONTRACT_NAME, normalizeReport } from "./telemetry-contract.js";
import {
  attemptBillingView,
  engineRestart,
  expectedAttemptNumber,
  outputDisposition,
  reportDisposition,
  storableTelemetry,
} from "./attempts.js";
import { calculateEngineCost, costSnapshot } from "./cost-breakdown.js";
import { chargedCredits, netHeld, refundedCredits } from "../commerce/credits.js";

export const CHARGEABLE_KINDS = ["ai_edit", "final_render", "rerender"];
export const SETTLEABLE_STATUSES = ["completed", "failed", "cancelled"];

// Shape and contract version first, so a malformed report is refused before any record is read.
// The retry number is part of the identity: without it a retry cannot be told from a replay, so a
// report that omits it is refused rather than guessed at.
export function validateReport(raw) {
  const normalized = normalizeReport(raw ?? {});
  const errors = [...normalized.errors];
  const number = normalized.report?.attempt_number;

  if (number === null || number === undefined) {
    errors.push({ code: "attempt_number_required" });
  } else if (!Number.isInteger(number) || number < 1) {
    errors.push({ code: "attempt_number_invalid", received: number });
  }

  if (normalized.ok && errors.length === 0) {
    return { ok: true, report: normalized.report, warnings: normalized.warnings };
  }
  return {
    ok: false,
    status: 422,
    body: {
      error: "invalid_report",
      contract: CONTRACT_NAME,
      errors: errors.slice(0, 12),
      warnings: normalized.warnings.slice(0, 12),
    },
  };
}

// The pinning rule: when a machine id is configured, only that machine may report at all.
export function engineAuthorised({ claimed = "", pinned = "" } = {}) {
  if (!pinned) return { ok: true };
  if (String(claimed ?? "") === String(pinned)) return { ok: true };
  return {
    ok: false,
    status: 403,
    body: { error: "engine_not_authorised", message: "This engine id is not the authorised machine." },
  };
}

// What a job's own ledger rows say. Derived from the rows, never stored twice.
export function ledgerTotals(rows = []) {
  return { held: netHeld(rows), charged: chargedCredits(rows), refunded: refundedCredits(rows), rows: rows.length };
}

function billingView({ report, job, ledger, reconciliation = null }) {
  const output = outputDisposition({ report });
  const view = attemptBillingView({ attempt: report, job, ledger, disposition: output.disposition });
  return {
    ...view,
    // A hold released because no finished output was confirmed reads as released, not as an
    // unexplained zero.
    state: reconciliation?.action === "release" ? "released" : view.state,
    output_disposition: output.disposition,
    settlement_blocked: output.disposition !== "complete",
    reconciliation: reconciliation?.action ?? "none",
    reconciliation_reason: reconciliation?.reason ?? "",
    settled_credits: reconciliation?.credits ?? 0,
  };
}

function refusal({ status, reason, report = null, expected = null }) {
  return {
    ok: false,
    status,
    body: {
      accepted: false,
      reason,
      attempt_id: report?.attempt_id ?? null,
      job_id: report?.job_id ?? null,
      ...(expected ? { expected_attempt_number: expected } : {}),
    },
  };
}

// `report` is already validated. Returns either a refusal to send straight back to the engine, or
// the record to store plus whether reconciliation should run for this job.
export function evaluateAttempt({
  report,
  job,
  existing = null,
  jobAttempts = [],
  settings = {},
  ledgerRows = [],
  pinned = "",
  now = null,
}) {
  if (!report) {
    return {
      ok: false,
      status: 422,
      body: { error: "invalid_report", contract: CONTRACT_NAME, errors: [{ code: "report_required" }], warnings: [] },
    };
  }

  if (report.project_id && job?.project_id && report.project_id !== job.project_id) {
    return { ok: false, status: 422, body: { error: "project_mismatch" } };
  }

  // Telemetry may only describe a job this machine actually held.
  if (job?.worker_id && pinned && job.worker_id !== pinned) {
    return {
      ok: false,
      status: 403,
      body: { error: "job_not_yours", message: "This job belongs to another engine." },
    };
  }

  // The retry sequence is authoritative. A number is mandatory (checked before this point), a new
  // attempt must take the next number in the job's chain, and an attempt keeps the number it was
  // created with. A restart may reuse its own attempt id, never another attempt's number.
  const expected = expectedAttemptNumber(jobAttempts);
  const number = Number(report.attempt_number);

  if (existing) {
    if (Number(existing.attempt_number) !== number) {
      return refusal({
        status: 409,
        reason: "attempt_number_locked",
        report,
        expected: Number(existing.attempt_number),
      });
    }
  } else {
    const holder = jobAttempts.find((attempt) => Number(attempt?.attempt_number) === number);
    if (holder && holder.attempt_id !== report.attempt_id) {
      return refusal({ status: 409, reason: "attempt_number_in_use", report, expected });
    }
    if (number > expected) {
      return refusal({ status: 409, reason: "attempt_number_out_of_sequence", report, expected });
    }
    if (number < expected) {
      return refusal({ status: 409, reason: "out_of_order_report", report, expected });
    }
  }

  const disposition = reportDisposition({ existing, incoming: report });
  if (!disposition.accept) {
    return {
      ok: false,
      status: disposition.status === "rejected" ? 409 : 200,
      duplicateOf: disposition.duplicate && existing ? existing : null,
      body: {
        accepted: false,
        reason: disposition.reason,
        duplicate: disposition.duplicate === true,
        stale: disposition.stale === true,
        attempt_id: report.attempt_id,
        job_id: report.job_id,
      },
    };
  }

  const ledger = ledgerTotals(ledgerRows);
  const cost = calculateEngineCost({
    model: settings?.cost_model,
    telemetry: report,
    flatCredits: settings?.tokens_per_video ?? 1,
    heldCredits: ledger.held,
  });
  const restart = engineRestart({ existing, incoming: report });
  // What the engine says happened to the finished video, and therefore whether a charge may settle.
  const output = outputDisposition({ report });
  const settlementGate = {
    allowed: output.disposition === "complete",
    disposition: output.disposition,
    reason: output.reason,
  };
  const reconcile =
    Boolean(job?.created_by_id) &&
    CHARGEABLE_KINDS.includes(job?.kind) &&
    SETTLEABLE_STATUSES.includes(job?.status);

  const record = {
    job_id: report.job_id,
    project_id: job?.project_id ?? "",
    attempt_id: report.attempt_id,
    attempt_number: number,
    contract_version: report.contract_version,
    contract: report.contract,
    engine_version: report.engine_version,
    engine_id: report.engine_id ?? pinned ?? "",
    outcome: report.outcome,
    status: "accepted",
    started_at: report.started_at,
    completed_at: report.completed_at,
    error_category: report.error_category,
    error_message: report.error_message,
    telemetry: storableTelemetry(report),
    values: report.values,
    models: (report.models ?? []).slice(0, 12),
    completeness: report.completeness,
    cost: costSnapshot(cost),
    billing: billingView({ report, job, ledger }),
    fingerprint: report.fingerprint,
    previous_attempt_id: report.previous_attempt_id,
    restart_detected: restart.restart === true,
    received_at: now ?? new Date().toISOString(),
  };

  return { ok: true, record, report, reconcile, ledger, disposition, cost, settlementGate };
}

// Billing is only final once reconciliation has run, so it is written a second time from the rows
// the ledger holds afterwards. Telemetry never decides a charge by itself.
export function settleRecord({ record, report, job, ledger, reconciliation = null, ledgerAfter = null }) {
  if (!record) return null;
  const totals = ledgerAfter ? ledgerTotals(ledgerAfter) : ledger;
  return { ...record, billing: billingView({ report, job, ledger: totals, reconciliation }) };
}

export function attemptResponse({ record, savedId = null, superseded = false, job = null }) {
  return {
    accepted: true,
    superseded: superseded === true,
    attempt: {
      id: savedId,
      attempt_id: record.attempt_id,
      job_id: record.job_id,
      outcome: record.outcome,
      attempt_number: record.attempt_number,
      output_disposition: record.billing?.output_disposition ?? null,
      completeness: record.completeness,
      cost: record.cost,
      billing: record.billing,
      restart_detected: record.restart_detected,
    },
    job_status: job?.status ?? null,
    job_retry: { attempts: job?.attempts ?? 0, error: job?.error ?? "" },
    contract: CONTRACT_NAME,
  };
}