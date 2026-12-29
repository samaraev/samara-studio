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
import { CONTRACT_NAME, contractDescriptor } from "@/lib/engine/telemetry-contract";
import { expectedAttemptNumber, retryChain } from "@/lib/engine/attempts";
import { arbitrateAttemptSlot } from "@/lib/engine/attempt-slot";
import { uncheckedStorage } from "@/lib/engine/output-evidence";
import { probeOutputObject } from "@/lib/engine/output-verification.server";
import {
  attemptResponse,
  engineAuthorised,
  evaluateAttempt,
  settleRecord,
  validateReport,
} from "@/lib/engine/ingest";
import { readSettings } from "@/lib/commerce/ledger.server";
import { reconcileJob } from "@/lib/commerce/reconcile.server";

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

async function jobLedgerRows(base44, userId, jobId) {
  if (!userId || !jobId) return [];
  return asItems(
    await base44.entities.TokenTransaction.filter({ user_id: userId, ref_type: "job", ref_id: jobId }, { limit: 30 }),
  );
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
        const pin = engineAuthorised({
          claimed: String(body?.engine_id || body?.report?.engine_id || "").slice(0, 80),
          pinned,
        });
        if (!pin.ok) return json(pin.body, pin.status);

        if (action === "attempt") {
          const validated = validateReport(body?.report ?? body);
          if (!validated.ok) return json(validated.body, validated.status);
          const report = validated.report;

          let job;
          try {
            job = await base44.entities.RenderJob.get(report.job_id);
          } catch {
            return json({ error: "unknown_job", message: "No job with that identifier." }, 404);
          }
          if (!job) return json({ error: "unknown_job" }, 404);

          const existingRows = asItems(
            await base44.entities.ProcessingAttempt.filter(
              { job_id: report.job_id, attempt_id: report.attempt_id },
              { sort: "-received_at", limit: 1 },
            ),
          );
          const existing = existingRows[0] ?? null;
          // The job's own attempt chain decides which number a new attempt may take.
          const jobAttempts = asItems(
            await base44.entities.ProcessingAttempt.filter(
              { job_id: report.job_id },
              { sort: "-attempt_number", limit: 50 },
            ),
          );
          const settings = await readSettings(base44);
          // The engine's word about its own upload is checked against the bucket before anything is
          // decided: a report naming an object storage cannot find is not a delivered video.
          const objectKey = report.fields?.output_object_key?.value ?? null;
          const storage = objectKey
            ? await probeOutputObject({ objectKey }).catch(() => uncheckedStorage("storage_error"))
            : uncheckedStorage("output_object_key_missing");
          const evaluation = evaluateAttempt({
            report,
            job,
            existing,
            jobAttempts,
            settings,
            ledgerRows: await jobLedgerRows(base44, job.created_by_id, job.id),
            pinned: pinned ?? "",
            storage,
          });

          if (!evaluation.ok) {
            // A replay is recorded, never counted twice.
            if (evaluation.duplicateOf) {
              await base44.entities.ProcessingAttempt.update(evaluation.duplicateOf.id, {
                duplicate_count: (evaluation.duplicateOf.duplicate_count ?? 0) + 1,
              });
            }
            return json(evaluation.body, evaluation.status);
          }

          // A new attempt claims its number before it may settle. Two simultaneous requests can both
          // write a row, because the entity layer has no unique constraint, so the slot is arbitrated
          // after the write: exactly one record keeps `accepted`, and only that one reconciles.
          let claimed = existing;
          if (!existing) {
            claimed = await base44.entities.ProcessingAttempt.create(evaluation.record);
            const chain = asItems(
              await base44.entities.ProcessingAttempt.filter(
                { job_id: report.job_id },
                { sort: "-attempt_number", limit: 50 },
              ),
            );
            const verdict = arbitrateAttemptSlot({
              candidates: chain.filter(
                (attempt) =>
                  Number(attempt.attempt_number) === Number(evaluation.record.attempt_number) &&
                  attempt.status !== "rejected",
              ),
              mineId: claimed.id,
            });
            if (!verdict.won) {
              await base44.entities.ProcessingAttempt.update(claimed.id, {
                status: "rejected",
                note: `Lost attempt number ${evaluation.record.attempt_number} to ${verdict.winner?.attempt_id ?? "another attempt"}.`,
              });
              return json(
                {
                  accepted: false,
                  reason: "attempt_number_in_use",
                  attempt_id: report.attempt_id,
                  job_id: report.job_id,
                  conflicting_attempt_id: verdict.winner?.attempt_id ?? null,
                  expected_attempt_number: expectedAttemptNumber(
                    chain.filter((attempt) => attempt.status !== "rejected"),
                  ),
                },
                409,
              );
            }
          }

          // Billing: only a job that already reached a terminal state can move credits, and the
          // reconciliation decides that from the job, never from the report.
          const reconciliation = evaluation.reconcile
            ? await reconcileJob({
                service: base44,
                settings,
                job,
                actorEmail: "engine",
                settlementGate: evaluation.settlementGate,
              })
            : null;
          const ledgerAfter =
            reconciliation?.action && reconciliation.action !== "none"
              ? await jobLedgerRows(base44, job.created_by_id, job.id)
              : null;

          const record = settleRecord({
            record: evaluation.record,
            report,
            job,
            ledger: evaluation.ledger,
            reconciliation,
            ledgerAfter,
          });

          const saved = await base44.entities.ProcessingAttempt.update(claimed.id, record);

          return json(
            attemptResponse({
              record,
              savedId: saved.id,
              superseded: evaluation.disposition?.supersedes === true,
              job,
            }),
          );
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