// Customer revision requests against a specific proposal version.
// A request never edits a proposal: it records what the customer wants changed and
// points at the version it was written for.

export const REVISION_KINDS = ["hook", "restore", "captions", "free_text"];

export const REVISION_STATUSES = ["submitted", "in_progress", "applied", "rejected"];

export function fingerprint(value) {
  const text = JSON.stringify(value ?? null);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** Same project + same proposal + same kind + same words + same target = the same request. */
export function revisionKey({ projectId, proposalId, kind, text = "", targetId = "" }) {
  return `rev:${fingerprint({
    projectId,
    proposalId,
    kind,
    text: String(text).trim().toLowerCase(),
    targetId: targetId || "",
  })}`;
}

/**
 * A revision must reference a proposal the customer could actually be looking at:
 * the newest version, awaiting review or already approved.
 */
export function revisionCheck(proposal, proposals = []) {
  if (!proposal) return { ok: false, reason: "missing" };
  const newest = proposals.reduce(
    (best, item) => (!best || (Number(item.version) || 0) > (Number(best.version) || 0) ? item : best),
    null,
  );
  if (!newest || newest.id !== proposal.id) return { ok: false, reason: "obsolete" };
  if (proposal.status === "superseded" || proposal.status === "rejected") {
    return { ok: false, reason: "not_reviewable" };
  }
  return { ok: true };
}

/** Engine-side instructions for one revision, in the shape the contract defines. */
export function revisionInstruction(revision) {
  const base = {
    kind: revision.kind,
    text: revision.text ?? "",
    proposal_version: revision.proposal_version ?? null,
  };
  if (revision.kind === "hook") return { ...base, target: revision.target_id ?? null, action: "alternative_hook" };
  if (revision.kind === "restore") return { ...base, target: revision.target_id ?? null, action: "restore_section" };
  if (revision.kind === "captions") return { ...base, target: revision.target_id ?? null, action: "correct_caption" };
  return { ...base, action: "free_text" };
}