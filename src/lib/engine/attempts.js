// Attempt bookkeeping for engine telemetry: which report wins, which is a replay, and what a retry
// looks like. Pure, so every ordering rule is testable without a database.
//
// The engine is not trusted to be well behaved. It may resend a report, deliver an older one after a
// newer one, restart mid-job and start a new attempt, or report the same attempt twice with a
// different timestamp. None of that may turn into a second settlement.

import { KINDS } from "./telemetry-contract.js";

const TERMINAL_OUTCOMES = ["completed", "failed", "cancelled"];

export function isTerminalOutcome(outcome) {
  return TERMINAL_OUTCOMES.includes(outcome);
}

export function attemptKey({ jobId, attemptId }) {
  return `${String(jobId ?? "").trim()}::${String(attemptId ?? "").trim()}`;
}

export function attemptIdentity(report) {
  return {
    jobId: report?.job_id ?? "",
    projectId: report?.project_id ?? "",
    attemptId: report?.attempt_id ?? "",
    key: attemptKey({ jobId: report?.job_id, attemptId: report?.attempt_id }),
  };
}

function timeOf(value) {
  const parsed = value ? new Date(value).getTime() : NaN;
  return Number.isFinite(parsed) ? parsed : 0;
}

// Decides what to do with an incoming report for an attempt that may already exist.
// `existing` is the stored attempt (or null). Never mutates anything.
export function reportDisposition({ existing = null, incoming = null, contract = null } = {}) {
  if (contract && contract.ok === false) {
    return { accept: false, reason: "unsupported_contract_version", status: "rejected" };
  }
  const identity = attemptIdentity(incoming);
  if (!identity.jobId || !identity.attemptId) {
    return { accept: false, reason: "invalid_identifier", status: "rejected" };
  }

  if (!existing) {
    return { accept: true, reason: "first_report", status: "accepted", isNew: true };
  }

  if (existing.fingerprint && existing.fingerprint === incoming.fingerprint) {
    return { accept: false, reason: "duplicate_report", status: "duplicate", duplicate: true };
  }

  const incomingAt = timeOf(incoming.completed_at);
  const storedAt = timeOf(existing.completed_at);
  if (incomingAt && storedAt && incomingAt < storedAt) {
    return { accept: false, reason: "out_of_order_report", status: "stale", stale: true };
  }

  // A stored terminal outcome is final for that attempt. A later report may enrich the same outcome
  // (a richer retry of the same attempt), but it may not rewrite a completed attempt as failed.
  if (isTerminalOutcome(existing.outcome) && existing.outcome !== incoming.outcome) {
    return { accept: false, reason: "attempt_outcome_locked", status: "rejected" };
  }

  return { accept: true, reason: "supersedes_previous_report", status: "accepted", supersedes: true };
}

// An engine restart during one attempt is visible as the same attempt id arriving with a new engine
// version or a start time after the stored completion. It is recorded, never billed again.
export function engineRestart({ existing = null, incoming = null } = {}) {
  if (!existing || !incoming) return { restart: false };
  if (existing.attempt_id !== incoming.attempt_id) return { restart: false };
  const versionChanged =
    existing.engine_version && incoming.engine_version && existing.engine_version !== incoming.engine_version;
  const startedAfter = timeOf(incoming.started_at) > timeOf(existing.completed_at) && timeOf(existing.completed_at) > 0;
  if (versionChanged || startedAfter) {
    return {
      restart: true,
      reason: versionChanged ? "engine_version_changed" : "restarted_after_completion",
    };
  }
  return { restart: false };
}

// Retry numbering from the reports themselves. The engine's own number is used when it sends one,
// otherwise the position in the ordered chain is the answer.
export function retryChain(attempts = []) {
  const ordered = [...attempts].sort((a, b) => timeOf(a.started_at) - timeOf(b.started_at));
  return ordered.map((attempt, index) => ({
    attempt_id: attempt.attempt_id,
    outcome: attempt.outcome ?? null,
    attempt_number: Number.isFinite(attempt.attempt_number) ? attempt.attempt_number : index + 1,
    engine_version: attempt.engine_version ?? null,
    previous_attempt_id: attempt.previous_attempt_id ?? null,
    completed_at: attempt.completed_at ?? null,
  }));
}

// The one line the operator needs: is this attempt chargeable, and on what basis.
export function attemptBillingView({ attempt, job, ledger = {} }) {
  const charged = Number(ledger.charged ?? 0);
  const held = Number(ledger.held ?? 0);
  const refunded = Number(ledger.refunded ?? 0);
  const settled = charged > 0;
  const outcome = attempt?.outcome ?? null;
  const jobStatus = job?.status ?? null;

  let state = "not_billable";
  if (settled && refunded > 0) state = "settled_then_refunded";
  else if (settled) state = "settled";
  else if (held > 0) state = "held";
  else if (jobStatus === "failed" || jobStatus === "cancelled") state = "released";
  else if (jobStatus === "completed") state = "completed_without_charge";

  const chargeable = jobStatus === "completed" && outcome === "completed";
  return {
    state,
    chargeable,
    held,
    charged,
    refunded,
    partial: outcome === "partial",
    note:
      outcome === "partial"
        ? "Partial processing is never billed as a completed job."
        : outcome === "failed" || outcome === "cancelled"
          ? "Failed and cancelled attempts are released, never charged."
          : chargeable
            ? "A completed attempt may settle the existing hold once."
            : "No charge applies to this attempt.",
  };
}

// Bounded copy of a report for storage: numbers, short strings, and model metadata only. Never
// stores a file, a blob or anything a customer uploaded.
export function storableTelemetry(report) {
  const fields = {};
  for (const [key, field] of Object.entries(report?.fields ?? {})) {
    if (field.kind === KINDS.notApplicable || field.kind === KINDS.unavailable) {
      fields[key] = { value: null, kind: field.kind };
      continue;
    }
    if (Array.isArray(field.value)) {
      fields[key] = { value: field.value.slice(0, 12), kind: field.kind };
      continue;
    }
    fields[key] = {
      value: typeof field.value === "string" ? field.value.slice(0, 1000) : field.value,
      kind: field.kind,
    };
  }
  return fields;
}