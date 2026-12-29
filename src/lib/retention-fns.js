// Operator retention functions. The scan is a dry run that reads records only. A delete run is
// possible only when the operator has switched deletion on in the settings AND confirms the run;
// it is off by default and nothing here runs on a schedule.

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { requireOwner } from "@/lib/admin-middleware";
import { isOwner } from "@/lib/admin";
import { planRetention } from "@/lib/retention/plan";

const store = () => import("@/lib/commerce/ledger.server");
const storage = () => import("@/lib/storage/service.server");

function asItems(page) {
  return Array.isArray(page) ? page : page?.items ?? [];
}

function adminOnly(user) {
  if (!isOwner(user)) throw new Error("Only the workspace owner can manage retention.");
}

const ACTIVE = ["queued", "downloading", "analysing", "rendering", "uploading", "cleaning"];

// Builds the delivery list from real records: one row per project that has a delivered file, with
// the status of its latest job so an active project can never be proposed for deletion.
async function collectDeliveries(service) {
  const [projectsPage, jobsPage, usersPage] = await Promise.all([
    service.entities.Project.list({ sort: "-updated_date", limit: 300 }),
    service.entities.RenderJob.list({ sort: "-created_date", limit: 600 }),
    service.entities.User.list({ limit: 500 }),
  ]);

  const latestJob = new Map();
  for (const job of asItems(jobsPage)) {
    if (!latestJob.has(job.project_id)) latestJob.set(job.project_id, job);
  }
  const emails = new Map(asItems(usersPage).map((user) => [user.id, user.email]));

  return asItems(projectsPage)
    .filter((project) => project.preview_uri)
    .map((project) => {
      const job = latestJob.get(project.id);
      return {
        projectId: project.id,
        name: project.name,
        customerEmail: emails.get(project.created_by_id) ?? null,
        previewUri: project.preview_uri,
        jobStatus: job?.status ?? null,
        deliveredAt: job?.completed_at || project.processing_completed_at || project.updated_date,
        lastDownloadedAt: project.last_downloaded_at ?? null,
        bytes: Number(job?.result_size_bytes ?? 0),
      };
    });
}

async function buildPlan(service) {
  const ledger = await store();
  const settings = await ledger.readSettings(service);
  const deliveries = await collectDeliveries(service);
  const plan = planRetention({
    deliveries,
    undownloadedDays: Number(settings.undownloaded_days ?? 14),
    afterDownloadHours: Number(settings.after_download_hours ?? 72),
    deletionEnabled: settings.deletion_enabled === true,
  });
  return { settings, plan };
}

export const getRetentionOverview = createServerFn({ method: "GET" })
  .middleware([requireUser, requireOwner])
  .handler(async ({ context }) => {
    adminOnly(context.user);
    const service = context.getBase44().asServiceRole;
    const { settings, plan } = await buildPlan(service);
    const runs = asItems(
      await service.entities.RetentionRun.list({ sort: "-created_date", limit: 20 }),
    );
    return {
      summary: plan.summary,
      rows: plan.rows.slice(0, 100),
      runs,
      settings: {
        undownloadedDays: Number(settings.undownloaded_days ?? 14),
        afterDownloadHours: Number(settings.after_download_hours ?? 72),
        deletionEnabled: settings.deletion_enabled === true,
      },
      storageConfigured: true,
    };
  });

export const recordRetentionRun = createServerFn({ method: "POST" })
  .middleware([requireUser, requireOwner])
  .validator(
    z.object({
      mode: z.enum(["dry_run", "delete"]),
      confirm: z.boolean().optional(),
      projectIds: z.array(z.string().min(1)).max(50).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    adminOnly(context.user);
    const service = context.getBase44().asServiceRole;
    const ledger = await store();
    const { settings, plan } = await buildPlan(service);
    const startedAt = new Date().toISOString();

    const selected = data.projectIds?.length
      ? plan.rows.filter((row) => row.actionable && data.projectIds.includes(row.projectId))
      : plan.rows.filter((row) => row.actionable);

    if (data.mode === "dry_run") {
      const run = await service.entities.RetentionRun.create({
        mode: "dry_run",
        actor_email: context.user.email ?? "",
        scanned: plan.summary.scanned,
        eligible: plan.summary.eligible,
        deleted: 0,
        failed: 0,
        freed_bytes: 0,
        status: "completed",
        started_at: startedAt,
        finished_at: new Date().toISOString(),
        note: `Dry run. ${plan.summary.eligible} deliveries would expire, freeing ${plan.summary.reclaimableBytes} bytes.`,
      });
      await ledger.audit(service, {
        actor_id: context.user.id,
        actor_email: context.user.email ?? "",
        action: "retention.dry_run",
        target_type: "RetentionRun",
        target_id: run.id,
        summary: `${plan.summary.eligible} eligible of ${plan.summary.scanned} deliveries`,
      });
      return { ok: true, run, plan: { summary: plan.summary, rows: selected } };
    }

    // Deletion is deliberately blocked until the operator switches it on, and again unless the
    // request carries an explicit confirmation.
    if (settings.deletion_enabled !== true) {
      const run = await service.entities.RetentionRun.create({
        mode: "delete",
        actor_email: context.user.email ?? "",
        scanned: plan.summary.scanned,
        eligible: plan.summary.eligible,
        deleted: 0,
        failed: 0,
        freed_bytes: 0,
        status: "blocked",
        started_at: startedAt,
        finished_at: new Date().toISOString(),
        error: "deletion_disabled",
        note: "Live deletion is disabled in the platform settings.",
      });
      await ledger.audit(service, {
        actor_id: context.user.id,
        actor_email: context.user.email ?? "",
        action: "retention.delete_blocked",
        target_type: "RetentionRun",
        target_id: run.id,
        summary: "Deletion refused: disabled in settings",
        result: "refused",
      });
      return { ok: false, reason: "deletion_disabled", run };
    }

    if (data.confirm !== true) return { ok: false, reason: "confirmation_required" };

    const svc = await storage();
    let deleted = 0;
    let failed = 0;
    let freed = 0;
    const outcomes = [];

    for (const row of selected) {
      try {
        const result = await svc.deleteStoredObjects([row.previewUri]);
        if (result?.deleted > 0) {
          deleted += 1;
          freed += row.bytes;
          // Only the delivered file is removed. The original uploads stay exactly where they are.
          await service.entities.Project.update(row.projectId, { preview_uri: "", preview_is_simulated: false });
          outcomes.push({ projectId: row.projectId, result: "deleted" });
        } else {
          failed += 1;
          outcomes.push({ projectId: row.projectId, result: "object_missing" });
        }
      } catch (error) {
        failed += 1;
        outcomes.push({ projectId: row.projectId, result: error?.message ?? "failed" });
      }
    }

    const run = await service.entities.RetentionRun.create({
      mode: "delete",
      actor_email: context.user.email ?? "",
      scanned: plan.summary.scanned,
      eligible: plan.summary.eligible,
      deleted,
      failed,
      freed_bytes: freed,
      status: failed ? "failed" : "completed",
      started_at: startedAt,
      finished_at: new Date().toISOString(),
      note: `${deleted} deliveries deleted, ${failed} failed. Original uploads untouched.`,
    });

    await ledger.audit(service, {
      actor_id: context.user.id,
      actor_email: context.user.email ?? "",
      action: "retention.deleted",
      target_type: "RetentionRun",
      target_id: run.id,
      summary: `${deleted} deliveries deleted, ${freed} bytes freed`,
      result: failed ? "failed" : "ok",
      details: { outcomes },
    });

    return { ok: true, run, outcomes };
  });