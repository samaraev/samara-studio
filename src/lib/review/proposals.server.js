// Writes a versioned proposal from an engine EDL and keeps the history honest:
// older versions are superseded (never edited), and open revisions of the previous
// version are marked applied against the new one.

import { latestProposal, nextProposalVersion, proposalFromEdl } from "./proposal";
import { notifyCustomer } from "@/lib/notifications/notify";

function asItems(page) {
  return Array.isArray(page) ? page : page?.items ?? [];
}

export async function recordProposal({
  service,
  project,
  edl,
  source = "engine",
  engineRef = null,
  previewUri = null,
  simulated = false,
  revisionOf = null,
}) {
  if (!service || !project?.id || !edl) return { proposal: null, reason: "invalid" };

  const draft = proposalFromEdl({ edl, project, source, engineRef, previewUri, simulated });
  const existing = asItems(
    await service.entities.EditProposal.filter(
      { project_id: project.id },
      { sort: "-version", limit: 30 },
    ),
  );

  const same = existing.find((proposal) => proposal.fingerprint === draft.fingerprint);
  if (same) return { proposal: same, duplicate: true };

  const previous = latestProposal(existing);
  const created = await service.entities.EditProposal.create({
    project_id: project.id,
    version: nextProposalVersion(existing),
    status: "awaiting_review",
    revision_of: previous?.id ?? revisionOf ?? "",
    preview_is_simulated: simulated === true,
    idempotency_key: `proposal:${project.id}:${draft.fingerprint}`,
    ...draft,
  });

  const superseded = existing.filter((proposal) =>
    ["awaiting_review", "approved"].includes(proposal.status),
  );
  if (superseded.length) {
    await service.entities.EditProposal.bulkUpdate(
      superseded.map((proposal) => ({
        id: proposal.id,
        status: "superseded",
        superseded_by: created.id,
      })),
    );
  }

  let resolved = 0;
  if (previous) {
    const open = asItems(
      await service.entities.RevisionRequest.filter(
        { project_id: project.id, proposal_id: previous.id },
        { limit: 50 },
      ),
    ).filter((revision) => ["submitted", "in_progress"].includes(revision.status));
    if (open.length) {
      const now = new Date().toISOString();
      await service.entities.RevisionRequest.bulkUpdate(
        open.map((revision) => ({
          id: revision.id,
          status: "applied",
          resolution_proposal_id: created.id,
          resolved_at: now,
        })),
      );
      resolved = open.length;
    }
  }

  if (project.created_by_id) {
    await notifyCustomer({
      service,
      kind: resolved ? "revision_completed" : "review_required",
      user: { id: project.created_by_id, email: project.created_by ?? "" },
      projectId: project.id,
      projectName: project.name,
      lang: project.language ?? "en",
      dedupeId: created.id,
    }).catch(() => null);
  }

  return { proposal: created, resolved };
}