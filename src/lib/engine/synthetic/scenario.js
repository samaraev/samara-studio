// A synthetic engine world: one isolated customer, one machine, a scripted job lifecycle and an
// in-memory credit ledger. No database, no network, no secret.
//
// What is real here: report validation, duplicate and ordering rules, cost derivation, billing views,
// attempt records, the pinning rule and every phase decision all come from the same modules the
// endpoint runs. What is simulated: the entity writes and the ledger rows, which mirror
// ledger.server.js (same idempotency keys, same planning functions, same refusal reasons).
//
// Nothing in this file reads the engine secret, and nothing it returns contains one.

import {
  CONTRACT_ID,
  CONTRACT_NAME,
  CONTRACT_VERSION,
  contractDescriptor,
  parseContractVersion,
} from "../telemetry-contract.js";
import {
  attemptResponse,
  engineAuthorised,
  evaluateAttempt,
  ledgerTotals,
  settleRecord,
  validateReport,
} from "../ingest.js";
import { billingDecision } from "../../commerce/billing.js";
import {
  accountState,
  holdKey,
  planHold,
  planRefund,
  planRelease,
  planSettle,
  refundKey,
  releaseKey,
  settleKey,
} from "../../commerce/credits.js";
import { jobPhase, reportedPercent } from "../job-phases.js";
import { retryChain } from "../attempts.js";

export const SYNTHETIC_SETTINGS = {
  currency: "EUR",
  tokens_per_video: 1,
  enforce_token_balance: true,
  refund_failed_jobs: true,
  refund_cancelled_jobs: true,
  cost_model: { mode: "flat" },
};

export const SYNTHETIC_CUSTOMER = { user_id: "synthetic-customer-1", email: "synthetic@example.invalid" };
export const SYNTHETIC_PROJECT = "synthetic-project-1";

export function createSyntheticWorld({ credits = 5, contractVersion = CONTRACT_VERSION, now = "2026-12-29T12:00:00.000Z" } = {}) {
  return {
    engine: {
      engine_id: "synthetic-win-01",
      engine_version: "rust-synthetic-0.1.0",
      contract_version: contractVersion,
    },
    customer: { ...SYNTHETIC_CUSTOMER },
    settings: { ...SYNTHETIC_SETTINGS },
    account: {
      user_id: SYNTHETIC_CUSTOMER.user_id,
      balance: credits,
      reserved: 0,
      lifetime_spent: 0,
      lifetime_refunded: 0,
    },
    rows: [],
    attempts: [],
    jobs: new Map(),
    steps: [],
    clock: new Date(now).getTime(),
  };
}

function nextTime(world) {
  world.clock += 1000;
  return new Date(world.clock).toISOString();
}

function rowsFor(world, jobId) {
  return world.rows.filter((row) => row.ref_type === "job" && row.ref_id === jobId);
}

function hasKey(world, key) {
  return world.rows.some((row) => row.idempotency_key === key);
}

function writeRow(world, row) {
  world.rows.push({ ref_type: "job", ...row });
}

function applyPlanned(world, planned) {
  world.account = {
    ...world.account,
    balance: planned.balance,
    reserved: planned.reserved,
    lifetime_spent: planned.spent ?? world.account.lifetime_spent,
    lifetime_refunded: planned.refunded ?? world.account.lifetime_refunded,
  };
}

export function registerJob(world, job = {}) {
  const record = {
    id: job.id ?? `synthetic-job-${world.jobs.size + 1}`,
    project_id: job.project_id ?? SYNTHETIC_PROJECT,
    kind: job.kind ?? "ai_edit",
    status: job.status ?? "queued",
    stage: job.stage ?? "queued",
    progress: job.progress ?? 0,
    attempts: job.attempts ?? 0,
    worker_id: job.worker_id ?? world.engine.engine_id,
    created_by_id: job.created_by_id ?? world.customer.user_id,
    error: job.error ?? "",
  };
  world.jobs.set(record.id, record);
  return record;
}

// The job lifecycle belongs to worker API v5, never to the engine. This stands in for it.
export function advanceJob(world, jobId, patch = {}) {
  const job = world.jobs.get(jobId);
  if (!job) throw new Error(`unknown synthetic job: ${jobId}`);
  const next = { ...job, ...patch };
  world.jobs.set(jobId, next);
  return next;
}

// Mirrors reconcileJob + the ledger writes it performs, using the same planning functions and the
// same idempotency keys, so a replay cannot move credits twice.
export function simulateReconcile(world, job, gate = null) {
  const totals = ledgerTotals(rowsFor(world, job.id));
  const decision = billingDecision({
    jobKind: job.kind,
    jobStatus: job.status,
    hasHold: totals.held > 0,
    hasCharge: totals.charged > 0,
    hasRefund: totals.refunded > 0,
    policy: {
      refundFailed: world.settings.refund_failed_jobs !== false,
      refundCancelled: world.settings.refund_cancelled_jobs !== false,
    },
  });

  if (decision.action === "none") return { jobId: job.id, action: "none", reason: decision.reason };
  if (!world.settings.enforce_token_balance && (decision.action === "hold" || decision.action === "settle")) {
    return { jobId: job.id, action: "none", reason: "credits_disabled" };
  }

  if (decision.action === "hold") {
    const key = holdKey(job.id);
    if (hasKey(world, key)) return { jobId: job.id, action: "hold", reason: decision.reason, ok: true, duplicate: true };
    const planned = planHold(world.account, world.settings.tokens_per_video ?? 1);
    if (!planned.ok) return { jobId: job.id, action: "hold", reason: decision.reason, ok: false, refused: planned.reason };
    applyPlanned(world, planned);
    writeRow(world, { kind: "reserve", tokens: 0, reserved_delta: planned.amount, idempotency_key: key, ref_id: job.id });
    return { jobId: job.id, action: "hold", reason: decision.reason, ok: true, credits: planned.amount };
  }

  if (decision.action === "settle" && gate && gate.allowed === false) {
    if (!totals.held) return { jobId: job.id, action: "none", reason: gate.reason };
    const releaseId = releaseKey(job.id);
    if (hasKey(world, releaseId)) {
      return { jobId: job.id, action: "release", reason: gate.reason, ok: true, duplicate: true };
    }
    const planned = planRelease(world.account, totals.held);
    if (!planned.ok) return { jobId: job.id, action: "release", reason: gate.reason, ok: false, refused: planned.reason };
    applyPlanned(world, planned);
    writeRow(world, {
      kind: "release",
      tokens: 0,
      reserved_delta: -planned.amount,
      idempotency_key: releaseId,
      ref_id: job.id,
      note: `Released: ${gate.disposition}`,
    });
    return { jobId: job.id, action: "release", reason: gate.reason, credits: planned.amount, ok: true };
  }

  if (decision.action === "settle") {
    const key = settleKey(job.id);
    if (hasKey(world, key)) return { jobId: job.id, action: "settle", reason: decision.reason, ok: true, duplicate: true };
    const credits = Math.min(world.settings.tokens_per_video ?? 1, totals.held);
    if (!credits) return { jobId: job.id, action: "none", reason: "nothing_held" };
    const planned = planSettle(world.account, credits);
    if (!planned.ok) return { jobId: job.id, action: "settle", reason: decision.reason, ok: false, refused: planned.reason };
    applyPlanned(world, planned);
    writeRow(world, { kind: "spend", tokens: -planned.amount, reserved_delta: -planned.amount, idempotency_key: key, ref_id: job.id });
    const remainder = totals.held - credits;
    if (remainder > 0) {
      const released = planRelease(world.account, remainder);
      if (released.ok) {
        applyPlanned(world, released);
        writeRow(world, {
          kind: "release",
          tokens: 0,
          reserved_delta: -released.amount,
          idempotency_key: releaseKey(job.id),
          ref_id: job.id,
        });
      }
    }
    return { jobId: job.id, action: "settle", reason: decision.reason, credits: planned.amount, ok: true };
  }

  if (decision.action === "release") {
    const key = releaseKey(job.id);
    if (hasKey(world, key)) return { jobId: job.id, action: "release", reason: decision.reason, ok: true, duplicate: true };
    const planned = planRelease(world.account, totals.held);
    if (!planned.ok) return { jobId: job.id, action: "release", reason: decision.reason, ok: false, refused: planned.reason };
    applyPlanned(world, planned);
    writeRow(world, { kind: "release", tokens: 0, reserved_delta: -planned.amount, idempotency_key: key, ref_id: job.id });
    return { jobId: job.id, action: "release", reason: decision.reason, credits: planned.amount, ok: true };
  }

  const key = refundKey(job.id);
  if (hasKey(world, key)) return { jobId: job.id, action: "refund", reason: decision.reason, ok: true, duplicate: true };
  const planned = planRefund(world.account, totals.charged);
  if (!planned.ok) return { jobId: job.id, action: "refund", reason: decision.reason, ok: false, refused: planned.reason };
  applyPlanned(world, planned);
  writeRow(world, { kind: "refund", tokens: planned.amount, reserved_delta: 0, idempotency_key: key, ref_id: job.id });
  return { jobId: job.id, action: "refund", reason: decision.reason, credits: planned.amount, ok: true };
}

function record(world, step) {
  const entry = {
    step: world.steps.length + 1,
    label: step.label ?? "",
    action: step.action ?? "",
    status: step.status ?? null,
    accepted: step.body?.accepted ?? null,
    reason: step.body?.reason ?? null,
    error: step.body?.error ?? null,
    note: step.note ?? "",
  };
  world.steps.push(entry);
  return { ...step, entry };
}

// One engine report, through the same decision path the endpoint uses.
export function report(world, payload, { label = "", now = null } = {}) {
  const pin = engineAuthorised({ claimed: payload?.engine_id, pinned: world.engine.engine_id });
  if (!pin.ok) return record(world, { label, action: "attempt", status: pin.status, body: pin.body });

  const validated = validateReport(payload);
  if (!validated.ok) return record(world, { label, action: "attempt", status: validated.status, body: validated.body });

  const parsed = validated.report;
  const job = world.jobs.get(parsed.job_id);
  if (!job) return record(world, { label, action: "attempt", status: 404, body: { error: "unknown_job" } });

  const existing = world.attempts.find((a) => a.job_id === parsed.job_id && a.attempt_id === parsed.attempt_id) ?? null;
  const evaluation = evaluateAttempt({
    report: parsed,
    job,
    existing,
    jobAttempts: world.attempts.filter((a) => a.job_id === parsed.job_id),
    settings: world.settings,
    ledgerRows: rowsFor(world, job.id),
    pinned: world.engine.engine_id,
    now: now ?? nextTime(world),
  });

  if (!evaluation.ok) {
    if (evaluation.duplicateOf) {
      const stored = world.attempts.find((a) => a.id === evaluation.duplicateOf.id);
      if (stored) stored.duplicate_count = (stored.duplicate_count ?? 0) + 1;
    }
    return record(world, { label, action: "attempt", status: evaluation.status, body: evaluation.body });
  }

  const reconciliation = evaluation.reconcile
    ? simulateReconcile(world, job, evaluation.settlementGate)
    : null;
  const ledgerAfter = reconciliation && reconciliation.action !== "none" ? rowsFor(world, job.id) : null;
  const settled = settleRecord({
    record: evaluation.record,
    report: parsed,
    job,
    ledger: evaluation.ledger,
    reconciliation,
    ledgerAfter,
  });

  let savedId;
  if (existing) {
    savedId = existing.id;
    const index = world.attempts.findIndex((a) => a.id === existing.id);
    world.attempts[index] = { ...settled, id: existing.id };
  } else {
    savedId = `synthetic-attempt-${world.attempts.length + 1}`;
    world.attempts.push({ ...settled, id: savedId });
  }

  return record(world, {
    label,
    action: "attempt",
    status: 200,
    body: attemptResponse({ record: settled, savedId, superseded: evaluation.disposition?.supersedes === true, job }),
    reconciliation,
  });
}

export function statusFor(world, jobId) {
  const attempts = world.attempts.filter((a) => a.job_id === jobId);
  return {
    job_id: jobId,
    contract: CONTRACT_NAME,
    attempts: attempts.map((a) => ({
      attempt_id: a.attempt_id,
      outcome: a.outcome,
      status: a.status,
      completeness: a.completeness?.label ?? "absent",
      duplicate_count: a.duplicate_count ?? 0,
    })),
    retry_chain: retryChain(attempts),
  };
}

export function acknowledgement(world, jobId) {
  const job = world.jobs.get(jobId);
  if (!job) return { error: "unknown_job" };
  const stop = ["cancelled", "failed", "completed"].includes(job.status);
  return { job_id: job.id, status: job.status, stop, reason: stop ? `job_${job.status}` : "job_active" };
}

export function contractHandshake(world) {
  const descriptor = contractDescriptor();
  return {
    contract: descriptor.contract,
    version: descriptor.version,
    supported: descriptor.supported_versions,
    engine_declares: `${CONTRACT_ID}/${world.engine.contract_version}`,
    accepted: parseContractVersion(`${CONTRACT_ID}/${world.engine.contract_version}`),
    rejects_newer: parseContractVersion(`${CONTRACT_ID}/${CONTRACT_VERSION + 1}`),
  };
}

// The operator's view of a synthetic run: the same facts the diagnostics page shows for a real job.
export function diagnostics(world) {
  const state = accountState(world.account);
  const jobs = [...world.jobs.values()];
  return {
    contract: CONTRACT_NAME,
    engine: { ...world.engine },
    customer: world.customer.user_id,
    account: { balance: state.balance, reserved: state.reserved, available: state.available, spent: state.spent },
    ledger: { rows: world.rows.length, ...ledgerTotals(world.rows) },
    jobs: jobs.map((job) => ({
      id: job.id,
      kind: job.kind,
      status: job.status,
      phase: jobPhase(job).id,
      percent: reportedPercent(job),
      held: ledgerTotals(rowsFor(world, job.id)).held,
      charged: ledgerTotals(rowsFor(world, job.id)).charged,
    })),
    attempts: world.attempts.map((a) => ({
      attempt_id: a.attempt_id,
      job_id: a.job_id,
      outcome: a.outcome,
      status: a.status,
      completeness: a.completeness?.label ?? "absent",
      attempt_number: a.attempt_number ?? null,
      output_disposition: a.billing?.output_disposition ?? null,
      duplicate_count: a.duplicate_count ?? 0,
      restart_detected: a.restart_detected === true,
      cost_basis: a.cost?.basis ?? null,
      billing: a.billing?.state ?? null,
      reconciliation: a.billing?.reconciliation ?? "none",
    })),
    retry_chains: Object.fromEntries(jobs.map((job) => [job.id, retryChain(world.attempts.filter((a) => a.job_id === job.id))])),
    steps: world.steps.map((s) => ({ step: s.step, label: s.label, status: s.status, accepted: s.accepted, reason: s.reason })),
  };
}

// A complete synthetic telemetry payload. `complete: false` sends an estimate for one cost field, so
// the difference between a measured and an estimated cost is visible in the run.
export function telemetryPayload(world, { jobId, attemptId, outcome = "completed", startedAt, completedAt, complete = true, previousAttemptId = null, engineVersion = null, attemptNumber = null, projectId = SYNTHETIC_PROJECT } = {}) {
  const base = {
    contract: `${CONTRACT_ID}/${world.engine.contract_version}`,
    job_id: jobId,
    project_id: projectId,
    attempt_id: attemptId,
    engine_id: world.engine.engine_id,
    engine_version: engineVersion ?? world.engine.engine_version,
    started_at: startedAt,
    completed_at: completedAt,
    outcome,
    models: [{ name: "whisper", version: "large-v3", quantization: "int8", role: "transcription" }],
  };
  // The engine numbers its own attempts; the fixture derives it from the identifier it already uses.
  const derived = attemptNumber ?? Number(String(attemptId).match(/^attempt-(\d+)$/)?.[1] ?? 0);
  if (derived > 0) base.attempt_number = derived;
  if (previousAttemptId) base.previous_attempt_id = previousAttemptId;
  if (outcome === "failed") {
    return { ...base, error_category: "render", error_message: "Synthetic render failure." };
  }
  if (!complete) {
    return { ...base, source_duration_seconds: { value: 61, kind: "estimated" } };
  }
  return {
    ...base,
    source_duration_seconds: 61,
    source_width: 1080,
    source_height: 1920,
    source_fps: 30,
    audio_duration_seconds: 61,
    speakers_detected: 1,
    analysis_seconds: 12,
    transcription_seconds: 20,
    vision_seconds: 4,
    editorial_seconds: 3,
    render_seconds: 33,
    gpu_seconds: 58,
    cpu_seconds: 91,
    model_calls: 3,
    peak_vram_mb: 6144,
    peak_ram_mb: 4096,
    output_duration_seconds: 42,
    output_width: 1080,
    output_height: 1920,
    output_fps: 30,
  };
}

// The scripted run the results document records.
export function runSyntheticLifecycle({ credits = 5 } = {}) {
  const world = createSyntheticWorld({ credits });
  const t = (n) => `2026-12-29T12:0${n}:00.000Z`;

  registerJob(world, { id: "synthetic-job-1", kind: "ai_edit", status: "queued", stage: "queued" });
  registerJob(world, { id: "synthetic-job-2", kind: "ai_edit", status: "queued", stage: "queued" });
  registerJob(world, { id: "synthetic-job-3", kind: "final_render", status: "queued", stage: "queued" });

  const handshake = contractHandshake(world);

  // The worker (v5) claims job 1 and the ledger holds one credit for it.
  advanceJob(world, "synthetic-job-1", { status: "rendering", stage: "render", progress: 40, attempts: 1 });
  const hold = simulateReconcile(world, world.jobs.get("synthetic-job-1"));

  // Attempt 1 finishes while the job is still marked active: telemetry must not settle anything.
  const first = report(
    world,
    telemetryPayload(world, { jobId: "synthetic-job-1", attemptId: "attempt-1", startedAt: t(1), completedAt: t(2) }),
    { label: "attempt 1 while the job is still running" },
  );

  // The worker finishes the job. Only now can a report settle the hold.
  advanceJob(world, "synthetic-job-1", { status: "completed", stage: "deliver", progress: 100 });

  const settled = report(
    world,
    telemetryPayload(world, {
      jobId: "synthetic-job-1",
      attemptId: "attempt-2",
      startedAt: t(2),
      completedAt: t(3),
      previousAttemptId: "attempt-1",
    }),
    { label: "attempt 2 after completion" },
  );

  const replay = report(
    world,
    telemetryPayload(world, {
      jobId: "synthetic-job-1",
      attemptId: "attempt-2",
      startedAt: t(2),
      completedAt: t(3),
      previousAttemptId: "attempt-1",
    }),
    { label: "identical replay of attempt 2" },
  );

  const stale = report(
    world,
    {
      ...telemetryPayload(world, {
        jobId: "synthetic-job-1",
        attemptId: "attempt-2",
        startedAt: t(2),
        completedAt: t(1),
        previousAttemptId: "attempt-1",
      }),
      gpu_seconds: 41,
    },
    { label: "out of order report for attempt 2" },
  );

  const locked = report(
    world,
    telemetryPayload(world, {
      jobId: "synthetic-job-1",
      attemptId: "attempt-2",
      startedAt: t(2),
      completedAt: t(4),
      outcome: "failed",
    }),
    { label: "attempt 2 rewritten as failed" },
  );

  const restarted = report(
    world,
    telemetryPayload(world, {
      jobId: "synthetic-job-1",
      attemptId: "attempt-3",
      startedAt: t(5),
      completedAt: t(6),
      engineVersion: "rust-synthetic-0.1.1",
    }),
    { label: "third attempt reported after the job completed" },
  );

  // The same attempt id arrives again after the engine restarted on a new build.
  const restartConfirmed = report(
    world,
    telemetryPayload(world, {
      jobId: "synthetic-job-1",
      attemptId: "attempt-3",
      startedAt: t(7),
      completedAt: t(8),
      engineVersion: "rust-synthetic-0.1.1",
    }),
    { label: "same attempt id after an engine restart" },
  );

  const foreign = report(
    world,
    { ...telemetryPayload(world, { jobId: "synthetic-job-1", attemptId: "attempt-4", startedAt: t(6), completedAt: t(7) }), engine_id: "synthetic-win-02" },
    { label: "report from an unauthorised machine id" },
  );

  const unknown = report(
    world,
    telemetryPayload(world, { jobId: "synthetic-job-99", attemptId: "attempt-x", startedAt: t(6), completedAt: t(7) }),
    { label: "report for a job that does not exist" },
  );

  const mismatched = report(
    world,
    telemetryPayload(world, { jobId: "synthetic-job-1", attemptId: "attempt-5", startedAt: t(6), completedAt: t(7), projectId: "synthetic-project-9" }),
    { label: "report naming another customer project" },
  );

  // Job 2 fails: the hold is released and nothing is charged.
  advanceJob(world, "synthetic-job-2", { status: "analysing", stage: "transcribe", progress: 20, attempts: 1 });
  const holdTwo = simulateReconcile(world, world.jobs.get("synthetic-job-2"));
  advanceJob(world, "synthetic-job-2", { status: "failed", stage: "transcribe", error: "Synthetic analysis failure." });
  const failed = report(
    world,
    telemetryPayload(world, { jobId: "synthetic-job-2", attemptId: "attempt-1", outcome: "failed", startedAt: t(7), completedAt: t(8) }),
    { label: "failed attempt releases the hold" },
  );

  // Job 3 stops part way: a partial outcome is recorded, never billed as a completion.
  advanceJob(world, "synthetic-job-3", { status: "rendering", stage: "render", progress: 55, attempts: 1 });
  const holdThree = simulateReconcile(world, world.jobs.get("synthetic-job-3"));
  advanceJob(world, "synthetic-job-3", { status: "failed", stage: "render", error: "Synthetic render stopped." });
  const partial = report(
    world,
    telemetryPayload(world, { jobId: "synthetic-job-3", attemptId: "attempt-1", outcome: "partial", startedAt: t(8), completedAt: t(9) }),
    { label: "partial attempt on a failed job" },
  );

  return {
    world,
    handshake,
    holds: [hold, holdTwo, holdThree],
    steps: [first, settled, replay, stale, locked, restarted, restartConfirmed, foreign, unknown, mismatched, failed, partial],
    diagnostics: diagnostics(world),
    status: statusFor(world, "synthetic-job-1"),
    ack: acknowledgement(world, "synthetic-job-1"),
  };
}