// Operator diagnostics for the local engine. Read-only: this module never moves a credit, never
// changes a job and never contacts the engine.

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { secrets } from "base44:runtime";
import { requireUser } from "@/lib/auth-middleware";
import { requireOwner as operatorGate } from "@/lib/admin-middleware";
import { isOwner } from "@/lib/admin";
import { CONTRACT_NAME, CONTRACT_VERSION } from "@/lib/engine/telemetry-contract";
import { attemptBillingView } from "@/lib/engine/attempts";
import { readCostModel } from "@/lib/commerce/cost-model";
import { chargedCredits, netHeld, refundedCredits } from "@/lib/commerce/credits";

function asItems(page) {
  return Array.isArray(page) ? page : page?.items ?? [];
}

async function requireOwner(context) {
  if (!isOwner(context.user)) {
    throw new Error("Only the workspace owner can open engine diagnostics.");
  }
}

export const getEngineOverview = createServerFn({ method: "GET" })
  .middleware([requireUser, operatorGate])
  .handler(async ({ context }) => {
    await requireOwner(context);
    const service = context.getBase44().asServiceRole;

    const [attemptsPage, jobsPage, projectsPage, settingsPage, workersPage] = await Promise.all([
      service.entities.ProcessingAttempt.list({ sort: "-received_at", limit: 40 }),
      service.entities.RenderJob.list({ sort: "-created_date", limit: 60 }),
      service.entities.Project.list({ sort: "-updated_date", limit: 100 }),
      service.entities.PlatformSettings.list({ limit: 1 }),
      service.entities.Worker.list({ sort: "-last_seen_at", limit: 1 }),
    ]);

    const attempts = asItems(attemptsPage);
    const jobs = asItems(jobsPage);
    const jobById = Object.fromEntries(jobs.map((job) => [job.id, job]));
    const projectNames = Object.fromEntries(asItems(projectsPage).map((project) => [project.id, project.name]));

    // One ledger read for every job in view, so the page never scans transaction history.
    const jobIds = [...new Set(attempts.map((attempt) => attempt.job_id).filter(Boolean))].slice(0, 40);
    const ledger = {};
    if (jobIds.length) {
      const rows = asItems(
        await service.entities.TokenTransaction.filter(
          { ref_type: "job", ref_id: { $in: jobIds } },
          { limit: 200 },
        ),
      );
      for (const row of rows) {
        ledger[row.ref_id] = [...(ledger[row.ref_id] ?? []), row];
      }
    }

    return {
      contract: { name: CONTRACT_NAME, version: CONTRACT_VERSION },
      engineTokenConfigured: Boolean(secrets.get("ENGINE_TOKEN")),
      enginePinned: Boolean(secrets.get("ENGINE_ID")),
      costModel: readCostModel(asItems(settingsPage)[0] ?? {}),
      enforceCredits: asItems(settingsPage)[0]?.enforce_token_balance === true,
      worker: asItems(workersPage)[0]
        ? {
            paused: asItems(workersPage)[0].paused === true,
            status: asItems(workersPage)[0].status ?? "unknown",
            engine_version: asItems(workersPage)[0].rust_engine_version ?? "",
            last_seen_at: asItems(workersPage)[0].last_seen_at ?? null,
          }
        : null,
      attempts: attempts.map((attempt) => {
        const job = jobById[attempt.job_id] ?? null;
        const rows = ledger[attempt.job_id] ?? [];
        return {
          id: attempt.id,
          job_id: attempt.job_id,
          project_name: projectNames[attempt.project_id] ?? null,
          attempt_id: attempt.attempt_id,
          attempt_number: attempt.attempt_number ?? 0,
          engine_version: attempt.engine_version ?? "",
          outcome: attempt.outcome ?? "",
          status: attempt.status ?? "",
          restart_detected: attempt.restart_detected === true,
          duplicate_count: attempt.duplicate_count ?? 0,
          error_category: attempt.error_category ?? "",
          error_message: attempt.error_message ?? "",
          started_at: attempt.started_at ?? null,
          completed_at: attempt.completed_at ?? null,
          received_at: attempt.received_at ?? null,
          completeness: attempt.completeness ?? null,
          cost: attempt.cost ?? null,
          billing: attemptBillingView({
            attempt,
            job,
            ledger: { held: netHeld(rows), charged: chargedCredits(rows), refunded: refundedCredits(rows) },
          }),
          job: job
            ? { status: job.status, kind: job.kind, attempts: job.attempts ?? 0, worker_id: job.worker_id ?? "" }
            : null,
        };
      }),
    };
  });

// The full stored telemetry for one attempt, loaded only when the operator opens it.
export const getAttemptDetail = createServerFn({ method: "GET" })
  .middleware([requireUser, operatorGate])
  .validator(z.object({ attemptId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    await requireOwner(context);
    const service = context.getBase44().asServiceRole;
    try {
      const attempt = await service.entities.ProcessingAttempt.get(data.attemptId);
      return attempt ?? null;
    } catch (error) {
      if (error?.status === 404) return null;
      throw error;
    }
  });