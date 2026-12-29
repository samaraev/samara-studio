// Customer review server functions: read a project's proposals, request a revision,
// approve the newest version. Project ownership is proved with the caller's own client
// (RLS hides another customer's project), then related records are read with the service
// role because proposals and notifications are written by the processing machine.

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { approvalCheck, latestProposal } from "@/lib/review/proposal";
import { REVISION_KINDS, revisionCheck, revisionInstruction, revisionKey } from "@/lib/review/revisions";
import { projectStage } from "@/lib/review/stage";
import { markNotificationsRead as markRead, notifyCustomer } from "@/lib/notifications/notify";

function asItems(page) {
  return Array.isArray(page) ? page : page?.items ?? [];
}

async function ownedProject(base44, projectId) {
  try {
    return await base44.entities.Project.get(projectId);
  } catch (error) {
    if (error?.status === 404) return null;
    throw error;
  }
}

export const getProjectReview = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(z.object({ projectId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const project = await ownedProject(base44, data.projectId);
    if (!project) return null;
    const service = context.getBase44().asServiceRole;

    const [proposalsPage, revisionsPage, jobsPage, notificationsPage] = await Promise.all([
      service.entities.EditProposal.filter({ project_id: project.id }, { sort: "-version", limit: 30 }),
      service.entities.RevisionRequest.filter({ project_id: project.id }, { sort: "-created_date", limit: 60 }),
      base44.entities.RenderJob.filter({ project_id: project.id }, { sort: "-created_date", limit: 10 }),
      service.entities.CustomerNotification.filter({ user_id: context.user.id }, { sort: "-created_date", limit: 8 }),
    ]);

    const proposals = asItems(proposalsPage);
    const revisions = asItems(revisionsPage);
    const jobs = asItems(jobsPage);
    const latest = latestProposal(proposals);

    let previewUrl = null;
    if (project.preview_uri) {
      try {
        const storage = await import("@/lib/storage/service.server");
        const signed = await storage.outputUrl({ base44, service, data: { projectId: project.id } });
        previewUrl = signed?.url ?? null;
      } catch {
        previewUrl = null;
      }
    }

    return {
      project,
      proposals,
      latest,
      revisions,
      jobs,
      notifications: asItems(notificationsPage),
      previewUrl,
      stage: projectStage({ project, proposals, jobs, revisions }),
      approval: latest ? approvalCheck(latest, proposals) : { ok: false, reason: "missing" },
    };
  });

export const requestRevision = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      projectId: z.string().min(1),
      proposalId: z.string().min(1),
      kind: z.enum(REVISION_KINDS),
      text: z.string().max(2000).optional(),
      targetId: z.string().max(160).optional(),
      clientKey: z.string().max(160).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const project = await ownedProject(base44, data.projectId);
    if (!project) throw new Error("This project is not available.");
    const service = context.getBase44().asServiceRole;

    const proposals = asItems(
      await service.entities.EditProposal.filter({ project_id: project.id }, { sort: "-version", limit: 30 }),
    );
    const proposal = proposals.find((item) => item.id === data.proposalId);
    const check = revisionCheck(proposal, proposals);
    if (!check.ok) {
      throw new Error(
        check.reason === "obsolete"
          ? "This proposal was replaced by a newer version. Review the newest one."
          : "This proposal can no longer receive revisions.",
      );
    }

    const key = data.clientKey
      ? `rev-client:${data.clientKey}`
      : revisionKey({
          projectId: project.id,
          proposalId: proposal.id,
          kind: data.kind,
          text: data.text ?? "",
          targetId: data.targetId ?? "",
        });

    const existing = asItems(
      await service.entities.RevisionRequest.filter(
        { project_id: project.id, idempotency_key: key },
        { limit: 1 },
      ),
    );
    if (existing.length) return { revision: existing[0], duplicate: true };

    const revision = await base44.entities.RevisionRequest.create({
      project_id: project.id,
      proposal_id: proposal.id,
      proposal_version: proposal.version,
      kind: data.kind,
      text: (data.text ?? "").trim(),
      target_id: data.targetId ?? "",
      status: "submitted",
      user_id: context.user.id,
      email: context.user.email ?? "",
      language: project.language ?? "en",
      idempotency_key: key,
      instruction: revisionInstruction({
        kind: data.kind,
        text: (data.text ?? "").trim(),
        target_id: data.targetId ?? "",
        proposal_version: proposal.version,
      }),
    });

    await notifyCustomer({
      service,
      kind: "revision_received",
      user: { id: context.user.id, email: context.user.email },
      projectId: project.id,
      projectName: project.name,
      lang: project.language ?? "en",
      dedupeId: revision.id,
    }).catch(() => null);

    return { revision, duplicate: false };
  });

export const approveProposal = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ projectId: z.string().min(1), proposalId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const project = await ownedProject(base44, data.projectId);
    if (!project) throw new Error("This project is not available.");
    const service = context.getBase44().asServiceRole;

    const proposals = asItems(
      await service.entities.EditProposal.filter({ project_id: project.id }, { sort: "-version", limit: 30 }),
    );
    const proposal = proposals.find((item) => item.id === data.proposalId);
    const check = approvalCheck(proposal, proposals);
    if (!check.ok) {
      throw new Error(
        check.reason === "obsolete"
          ? "This proposal was replaced by a newer version. Approve the newest one."
          : "This proposal cannot be approved.",
      );
    }
    if (check.already) return { approved: true, already: true, proposal };

    const now = new Date().toISOString();
    const updated = await service.entities.EditProposal.update(proposal.id, {
      status: "approved",
      approved_at: now,
      approved_by_email: context.user.email ?? "",
    });
    await service.entities.Project.update(project.id, {
      project_meta: {
        ...(project.project_meta ?? {}),
        approved_proposal_id: proposal.id,
        approved_proposal_version: proposal.version,
        approved_at: now,
      },
    });
    return { approved: true, proposal: updated };
  });

export const markNotificationsRead = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .handler(async ({ context }) =>
    markRead({ service: context.getBase44().asServiceRole, userId: context.user.id }),
  );