// Engine telemetry endpoint. The local engine reports what it did; this route records it and lets the
// existing reconciliation settle at most one charge for the job.
//
// Auth: header `x-engine-token` (or Bearer) must equal the ENGINE_TOKEN secret. If ENGINE_ID is set,
// the engine_id in the request must equal it, so a token leaked from one machine cannot post another
// machine's telemetry.
//
// This route deliberately cannot:
//   - claim, start, advance, fail or cancel a job (that stays with worker API v5),
//   - read customer records beyond the one job the report names,
//   - touch media, projects or the timeline,
//   - move credits itself: it calls the same reconciliation the rest of the app uses.
//
// Actions (POST JSON): contract, attempt, status, ack.

import { createFileRoute } from "@tanstack/react-router";
import { secrets } from "base44:runtime";
import { CONTRACT_NAME, contractDescriptor, normalizeReport } from "@/lib/engine/telemetry-contract";
import {
  attemptBillingView,
  engineRestart,
  reportDisposition,
  retryChain,
  storableTelemetry,
} from "@/lib/engine/attempts";
import { calculateEngineCost, costSnapshot } from "@/lib/engine/cost-breakdown";
import { chargedCredits, netHeld, refundedCredits } from "@/lib/commerce/credits";
import { readSettings } from "@/lib/commerce/ledger.server";
import { reconcileJob } from "@/lib/commerce/reconcile.server";

const CHARGEABLE = ["ai_edit", "final_render", "rerender"];

function json(body, status = 200) {
  return Response.json(body, { status });
}

function asItems(page) {
  return Array.isArray(page) ? page : page?.items ?? [];
}

// Constant-time comparison, so a wrong token cannot be discovered by timing it.
function sameSecret(given, expected) {
  if (typeof given !== "string" || typeof expected !== "string") return false;
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let index = 0; index < given.length; index += 1) {
    diff |= given.charCodeAt(index) ^ expected.charCodeAt(index);
  }
  return diff === 0;
}

function presentedToken(request) {
  const header = request.headers.get("x-engine-token");
  if (header) return header;
  const auth = request.headers.get("authorization") || "";
  return auth.replace(/^Bearer\s+/i, "");
}

async function ledgerFor(base44, userId, jobId) {
  if (!userId || !jobId) return { held: 0, charged: 0, refunded: 0, rows: 0 };
  const rows = asItems(
    await base44.entities.TokenTransaction.filter({ user_id: userId, ref_type: "job", ref_id: jobId }, { limit: 30 }),
  );
  return { held: netHeld(rows), charged: chargedCredits(rows), refunded: refundedCredits(rows), rows: rows.length };
}

export const Route = createFileRoute("/api/public-routes/engine")({
  server: {
    handlers: {
      POST: async ({ request, context }) => {
        const expected = secrets.get("ENGINE_TOKEN");
        if (!expected) {
          return json(
            {
              error: "engine_token_not_configured",
              message: "Set ENGINE_TOKEN in the app's secrets before the local engine can report telemetry.",
            },
            503,
          );
        }
        if (!sameSecret(presentedToken(request), expected)) return json({ error: "unauthorized" }, 401);

        let body;
        try {
          body = await request.json();
        } catch {
          return json({ error: "invalid_json" }, 400);
        }

        const action = String(body?.action || "");
        const base44 = context.getBase44().asServiceRole;

        if (action === "contract") {
          return json({ contract: contractDescriptor() });
        }

        const pinned = secrets.get("ENGINE_ID");
        if (pinned) {
          const claimed = String(body?.engine_id || body?.report?.engine_id || "").slice(0, 80);
          if (claimed !== pinned) {
            return json(
              { error: "engine_not_authorised", message: "This engine id is not the authorised machine." },
              403,
            );
          }
        }

        if (action === "attempt") {
          const normalized = normalizeReport(body?.report ?? body);
          if (!normalized.ok) {
            return json(
              {
                error: "invalid_report",
                contract: CONTRACT_NAME,
                errors: normalized.errors.slice(0, 12),
                warnings: normalized.warnings.slice(0, 12),
              },
              422,
            );
          }
          const report = normalized.report;

          let job;
          try {
            job = await base44.entities.RenderJob.get(report.job_id);
          } catch {
            return json({ error: "unknown_job", message: "No job with that identifier." }, 404);
          }
          if (!job) return json({ error: "unknown_job" }, 404);
          if (report.project_id && job.project_id && report.project_id !== job.project_id) {
            return json({ error: "project_mismatch" }, 422);
          }
          // Telemetry may only describe a job this machine actually held.
          if (job.worker_id && pinned && job.worker_id !== pinned) {
            return json({ error: "job_not_yours", message: "This job belongs to another engine." }, 403);
          }

          const existingRows = asItems(
            await base44.entities.ProcessingAttempt.filter(
              { job_id: report.job_id, attempt_id: report.attempt_id },
              { sort: "-received_at", limit: 1 },
            ),
          );
          const existing = existingRows[0] ?? null;
          const disposition = reportDisposition({ existing, incoming: report, contract: normalized.contract });

          if (!disposition.accept) {
            if (disposition.duplicate && existing) {
              await base44.entities.ProcessingAttempt.update(existing.id, {
                duplicate_count: (existing.duplicate_count ?? 0) + 1,
              });
            }
            return json(
              {
                accepted: false,
                reason: disposition.reason,
                duplicate: disposition.duplicate === true,
                stale: disposition.stale === true,
                attempt_id: report.attempt_id,
                job_id: report.job_id,
              },
              disposition.status === "rejected" ? 409 : 200,
            );
          }

          const settings = await readSettings(base44);
          const ledger = await ledgerFor(base44, job.created_by_id, job.id);
          const cost = calculateEngineCost({
            model: settings.cost_model,
            telemetry: report,
            flatCredits: settings.tokens_per_video ?? 1,
            heldCredits: ledger.held,
          });
          const restart = engineRestart({ existing, incoming: report });

          // Billing: only a job that already reached a terminal state can move credits, and the
          // reconciliation decides that from the job, never from the report. Telemetry cannot
          // complete a job, and a partial attempt is never billed as a completed one.
          let reconciliation = null;
          if (job.created_by_id && CHARGEABLE.includes(job.kind) && ["completed", "failed", "cancelled"].includes(job.status)) {
            reconciliation = await reconcileJob({
              service: base44,
              settings,
              job,
              actorEmail: "engine",
            });
          }

          const ledgerAfter = reconciliation?.action && reconciliation.action !== "none"
            ? await ledgerFor(base44, job.created_by_id, job.id)
            : ledger;
          const billing = attemptBillingView({
            attempt: report,
            job,
            ledger: { held: ledgerAfter.held, charged: ledgerAfter.charged, refunded: ledgerAfter.refunded },
          });

          const record = {
            job_id: report.job_id,
            project_id: job.project_id,
            attempt_id: report.attempt_id,
            attempt_number: report.attempt_number ?? ((job.attempts ?? 0) || 1),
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
            billing: {
              ...billing,
              reconciliation: reconciliation?.action ?? "none",
              reconciliation_reason: reconciliation?.reason ?? "",
              settled_credits: reconciliation?.credits ?? 0,
            },
            fingerprint: report.fingerprint,
            previous_attempt_id: report.previous_attempt_id,
            restart_detected: restart.restart === true,
            received_at: new Date().toISOString(),
          };

          const saved = existing
            ? await base44.entities.ProcessingAttempt.update(existing.id, record)
            : await base44.entities.ProcessingAttempt.create(record);

          return json({
            accepted: true,
            superseded: disposition.supersedes === true,
            attempt: {
              id: saved.id,
              attempt_id: report.attempt_id,
              job_id: report.job_id,
              outcome: report.outcome,
              completeness: report.completeness,
              cost: record.cost,
              billing: record.billing,
              restart_detected: record.restart_detected,
            },
            job_status: job.status,
            job_retry: {
              attempts: job.attempts ?? 0,
              error: job.error ?? "",
            },
            contract: CONTRACT_NAME,
          });
        }

        if (action === "status") {
          const jobId = String(body?.job_id || "").slice(0, 80);
          if (!jobId) return json({ error: "job_id_required" }, 400);
          const attempts = asItems(
            await base44.entities.ProcessingAttempt.filter({ job_id: jobId }, { sort: "received_at", limit: 20 }),
          );
          return json({
            job_id: jobId,
            contract: CONTRACT_NAME,
            attempts: attempts.map((attempt) => ({
              attempt_id: attempt.attempt_id,
              outcome: attempt.outcome,
              status: attempt.status,
              completeness: attempt.completeness?.label ?? "absent",
              received_at: attempt.received_at,
              duplicate_count: attempt.duplicate_count ?? 0,
            })),
            retry_chain: retryChain(attempts),
          });
        }

        // Cancellation acknowledgement. Read-only: the worker API owns the lifecycle, so this only
        // tells the engine whether to stop and what the job's state is.
        if (action === "ack") {
          const jobId = String(body?.job_id || "").slice(0, 80);
          if (!jobId) return json({ error: "job_id_required" }, 400);
          let job;
          try {
            job = await base44.entities.RenderJob.get(jobId);
          } catch {
            return json({ error: "unknown_job" }, 404);
          }
          const stop = ["cancelled", "failed", "completed"].includes(job.status);
          return json({
            job_id: job.id,
            status: job.status,
            stop,
            reason: stop ? `job_${job.status}` : "job_active",
            contract: CONTRACT_NAME,
          });
        }

        return json({ error: "unknown_action" }, 400);
      },
    },
  },
});