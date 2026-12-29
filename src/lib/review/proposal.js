// Versioned edit proposals.
//
// A proposal is an immutable snapshot of what the engine (or the labelled test worker)
// thinks the cut should be. Its content never changes after creation: a new cut is a new
// proposal with a higher version, and the previous one is marked superseded.

export const PROPOSAL_CONTRACT_VERSION = 2;

export const PROPOSAL_STATUSES = ["awaiting_review", "approved", "superseded", "rejected"];

export const PROPOSAL_SOURCES = ["engine", "test_worker", "manual"];

// FNV-1a over a stable JSON string. Enough to detect "same content", not a security hash.
export function fingerprint(value) {
  const text = JSON.stringify(value ?? null);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function secondsFromFrames(frames, fps) {
  return Math.round(((Number(frames) || 0) / (fps || 30)) * 1000) / 1000;
}

function normalizeCaptions(edl, fps) {
  const fromEdl = (edl?.captions ?? []).map((caption, index) => ({
    id: caption.id ?? `cap-${index}`,
    start: Number(caption.start ?? 0),
    end: Number(caption.end ?? 0),
    text: String(caption.text ?? "").trim(),
    words: (caption.words ?? []).map((word) => ({
      text: String(word.w ?? word.text ?? ""),
      start: Number(word.start ?? 0),
      end: Number(word.end ?? 0),
    })),
  }));
  if (fromEdl.length) return fromEdl;
  // Some engines deliver captions as text clips on the overlay track.
  return (edl?.clips ?? [])
    .filter((clip) => clip.type === "text" && clip.role === "caption")
    .map((clip, index) => ({
      id: clip.id ?? `cap-${index}`,
      start: secondsFromFrames(clip.start, fps),
      end: secondsFromFrames((clip.start ?? 0) + (clip.duration ?? 0), fps),
      text: String(clip.text?.content ?? clip.label ?? "").trim(),
      words: [],
    }))
    .filter((caption) => caption.text);
}

/**
 * Builds the proposal payload from a Samara EDL. Everything the engine did not report is
 * left empty and declared unsupported in `capabilities`, so the review screen can say
 * "pending" instead of inventing an explanation.
 */
export function proposalFromEdl({
  edl,
  project,
  source = "engine",
  engineRef = null,
  previewUri = null,
  simulated = false,
} = {}) {
  const fps = edl?.fps || project?.fps || 30;
  const meta = edl?.meta ?? {};
  const videoClips = (edl?.clips ?? [])
    .filter((clip) => clip.type === "video")
    .sort((a, b) => (a.start ?? 0) - (b.start ?? 0));

  const segments = videoClips.map((clip, index) => ({
    id: clip.id ?? `seg-${index}`,
    index,
    start_frame: clip.start ?? 0,
    end_frame: (clip.start ?? 0) + (clip.duration ?? 0),
    start: secondsFromFrames(clip.start, fps),
    end: secondsFromFrames((clip.start ?? 0) + (clip.duration ?? 0), fps),
    source_id: clip.mediaId ?? null,
    source_label: clip.label ?? "",
    reason: clip.reason ?? clip.note ?? null,
    text: String(clip.text ?? "").trim(),
  }));

  const removed = (meta.removed_sections ?? []).map((section, index) => ({
    id: section.id ?? `removed-${index}`,
    start: Number(section.start ?? 0),
    end: Number(section.end ?? 0),
    source_id: section.source_id ?? section.mediaId ?? null,
    source_label: section.source_label ?? section.label ?? "",
    reason: section.reason ?? null,
    restorable: section.restorable !== false,
  }));

  const captions = normalizeCaptions(edl, fps);

  const hook = meta.hook
    ? {
        segment_id: meta.hook.segment_id ?? segments[0]?.id ?? null,
        start: Number(meta.hook.start ?? segments[0]?.start ?? 0),
        end: Number(meta.hook.end ?? segments[0]?.end ?? 0),
        text: String(meta.hook.text ?? "").trim(),
        reason: meta.hook.reason ?? null,
        score: meta.hook.score ?? null,
      }
    : segments[0]
      ? {
          segment_id: segments[0].id,
          start: segments[0].start,
          end: segments[0].end,
          text: segments[0].text,
          reason: null,
          score: null,
        }
      : null;

  const alternatives = (meta.hook_alternatives ?? []).map((option, index) => ({
    id: option.id ?? `alt-${index}`,
    segment_id: option.segment_id ?? null,
    start: Number(option.start ?? 0),
    end: Number(option.end ?? 0),
    text: String(option.text ?? "").trim(),
    reason: option.reason ?? null,
    score: option.score ?? null,
  }));

  const summary =
    meta.summary && typeof meta.summary === "object"
      ? { en: meta.summary.en ?? null, ru: meta.summary.ru ?? null }
      : meta.summary
        ? { en: String(meta.summary), ru: null }
        : { en: null, ru: null };

  const sourceSeconds = (edl?.media ?? []).reduce((total, item) => total + (Number(item.durationSeconds) || 0), 0);
  const outputSeconds = segments.reduce((total, segment) => total + (segment.end - segment.start), 0);

  const capabilities = {
    hook: Boolean(hook),
    hook_alternatives: alternatives.length > 0,
    reasons: segments.some((segment) => Boolean(segment.reason)) || Boolean(summary.en || summary.ru),
    removed_sections: removed.length > 0,
    restore: removed.some((section) => section.restorable),
    captions: captions.length > 0,
    caption_word_timing: captions.some((caption) => caption.words.length > 0),
  };

  const body = {
    contract_version: PROPOSAL_CONTRACT_VERSION,
    source,
    engine_ref: engineRef,
    simulated: simulated === true,
    fps,
    duration_frames: Math.round(outputSeconds * fps),
    hook,
    hook_alternatives: alternatives,
    segments,
    removed,
    captions,
    summary,
    stats: {
      kept_count: segments.length,
      removed_count: removed.length,
      source_seconds: Math.round(sourceSeconds * 10) / 10,
      output_seconds: Math.round(outputSeconds * 10) / 10,
    },
    capabilities,
    preview_uri: previewUri,
    unsupported: (edl?.unsupported ?? []).slice(0, 50),
  };

  return { ...body, fingerprint: fingerprint(body) };
}

export function nextProposalVersion(proposals = []) {
  return proposals.reduce((max, proposal) => Math.max(max, Number(proposal.version) || 0), 0) + 1;
}

export function latestProposal(proposals = []) {
  return proposals.reduce(
    (best, proposal) => (!best || (Number(proposal.version) || 0) > (Number(best.version) || 0) ? proposal : best),
    null,
  );
}

/**
 * Approval is only ever possible for the newest proposal, and only while it awaits review.
 * An older version is obsolete the moment a newer one exists.
 */
export function approvalCheck(proposal, proposals = []) {
  if (!proposal) return { ok: false, reason: "missing" };
  const latest = latestProposal(proposals);
  if (!latest || latest.id !== proposal.id) return { ok: false, reason: "obsolete" };
  if (proposal.status === "approved") return { ok: true, already: true };
  if (proposal.status !== "awaiting_review") return { ok: false, reason: "not_reviewable" };
  return { ok: true };
}

/** True when the newest proposal is still waiting for the customer. */
export function awaitingReview(proposals = []) {
  const latest = latestProposal(proposals);
  return Boolean(latest && latest.status === "awaiting_review");
}