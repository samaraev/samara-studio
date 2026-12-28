// Turns an edit plan into a Samara EDL. Pure and deterministic: every clip points at a real
// asset id from the project's media list, and every source range is clamped to that asset's
// real duration, so a plan from a model can never invent footage.
//
// Two producers exist:
// - validatePlan: segments chosen by the model from a real transcript.
// - heuristicSegments: a paced cut used when no speech was found, skipping detected silences.

import { createEmptyEdl, framesFromSeconds } from "@/lib/edl/samara";

const MAX_SEGMENTS = 40;
const MIN_SEGMENT_SECONDS = 0.4;
const MAX_CAPTION_CHARS = 140;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function validatePlan(plan, media) {
  const byId = new Map((media ?? []).map((asset) => [asset.id, asset]));
  const segments = [];

  for (const raw of plan?.segments ?? []) {
    if (segments.length >= MAX_SEGMENTS) break;
    const asset = byId.get(raw?.mediaId);
    if (!asset) continue;
    const duration = Number(asset.duration_seconds) || 0;
    if (duration <= MIN_SEGMENT_SECONDS) continue;

    const sourceIn = clamp(Number(raw?.sourceIn) || 0, 0, Math.max(0, duration - MIN_SEGMENT_SECONDS));
    const sourceOut = clamp(Number(raw?.sourceOut) || 0, sourceIn + MIN_SEGMENT_SECONDS, duration);
    if (sourceOut - sourceIn < MIN_SEGMENT_SECONDS) continue;

    segments.push({
      mediaId: asset.id,
      sourceIn: Number(sourceIn.toFixed(2)),
      sourceOut: Number(sourceOut.toFixed(2)),
      caption: String(raw?.caption ?? "").trim().slice(0, MAX_CAPTION_CHARS),
    });
  }
  return segments;
}

/**
 * A paced cut for sources with no usable speech. It never invents content: it walks each
 * asset in order, stops a segment where the browser detected a silence, and stops once the
 * target duration is reached.
 */
export function heuristicSegments(media, { targetSeconds = 45, maxSegmentSeconds = 7 } = {}) {
  const segments = [];
  let total = 0;

  for (const asset of media ?? []) {
    const duration = Number(asset.duration_seconds) || 0;
    if (duration < 1.5) continue;
    const silences = (asset.silences ?? []).slice(0, 60);

    let cursor = Math.min(duration * 0.05, 2);
    while (total < targetSeconds && cursor + 1 < duration) {
      let end = Math.min(duration, cursor + maxSegmentSeconds);
      const silence = silences.find((range) => cursor + 0.5 < range.start && range.start < end);
      if (silence) end = silence.start;
      if (end - cursor < 1) {
        cursor = Math.min(duration, end + 0.6);
        continue;
      }
      segments.push({
        mediaId: asset.id,
        sourceIn: Number(cursor.toFixed(2)),
        sourceOut: Number(end.toFixed(2)),
        caption: "",
      });
      total += end - cursor;
      cursor = end + 0.3;
    }
    if (total >= targetSeconds) break;
  }
  return segments;
}

export function edlFromPlan({
  name = "",
  projectName = "",
  aspectRatio = "16:9",
  fps = 30,
  language = "en",
  brief = "",
  media = [],
  plan = {},
} = {}) {
  const edl = createEmptyEdl({ name: name || projectName, aspectRatio, fps, mode: "ai" });
  edl.media = (media ?? []).map((asset) => ({
    id: asset.id,
    name: asset.name,
    uri: asset.file_uri,
    kind: asset.kind ?? "video",
    durationSeconds: asset.duration_seconds ?? 0,
    fps: asset.fps ?? fps,
    width: asset.width,
    height: asset.height,
  }));

  const segments = validatePlan(plan, media);
  if (!segments.length) {
    edl.unsupported.push("The edit plan contained no usable segments; the timeline was left untouched.");
    return edl;
  }

  const byId = new Map((media ?? []).map((asset) => [asset.id, asset]));
  const canvas = edl.canvas;
  const captionSeconds = Math.min(4.5, Math.max(1.2, segments[0] ? segments[0].sourceOut - segments[0].sourceIn : 4));
  let cursor = 0;

  segments.forEach((segment, index) => {
    const asset = byId.get(segment.mediaId);
    if (!asset) return;
    const sourceIn = framesFromSeconds(segment.sourceIn, fps);
    const sourceOut = Math.max(sourceIn + 1, framesFromSeconds(segment.sourceOut, fps));
    const duration = sourceOut - sourceIn;
    const audioOnly = asset.kind === "audio";

    if (!audioOnly) {
      edl.clips.push({
        id: `ai-v1-${index}`,
        trackId: "v1",
        type: "video",
        mediaId: asset.id,
        start: cursor,
        duration,
        sourceIn,
        sourceOut,
        speed: 1,
        volume: 0,
        transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
        transitionIn: index > 0 ? { type: "crossfade", durationFrames: Math.round(fps * 0.3) } : null,
        label: `${asset.name} · ${index + 1}`,
      });
    }

    edl.clips.push({
      id: `ai-a1-${index}`,
      trackId: "a1",
      type: "audio",
      mediaId: asset.id,
      start: cursor,
      duration,
      sourceIn,
      sourceOut,
      volume: 0,
      fadeIn: 0.3,
      fadeOut: 0.4,
      label: asset.name,
    });

    if (segment.caption) {
      const captionFrames = Math.min(duration, framesFromSeconds(captionSeconds, fps));
      edl.clips.push({
        id: `ai-cap-${index}`,
        trackId: "v2",
        type: "text",
        role: "caption",
        start: cursor,
        duration: captionFrames,
        text: {
          content: segment.caption,
          fontSize: Math.round(canvas.width * 0.028),
          color: "#ffffff",
          align: "center",
          position: "bottom",
          presetId: "clean-title",
        },
        label: segment.caption.slice(0, 40),
      });
      edl.captions.push({
        id: `cap-ai-${index}`,
        clipId: `ai-cap-${index}`,
        start: cursor,
        end: cursor + captionFrames,
        text: segment.caption,
        language,
        style: {
          fontSize: Math.round(canvas.width * 0.028),
          color: "#ffffff",
          align: "center",
          position: "bottom",
          presetId: "clean-title",
        },
      });
    }

    cursor += duration;
  });

  const title = String(plan?.title ?? "").trim().slice(0, 64) || projectName || name;
  if (title) {
    edl.clips.push({
      id: "ai-title",
      trackId: "v2",
      type: "text",
      role: "title",
      start: 0,
      duration: framesFromSeconds(2.6, fps),
      text: {
        content: title,
        fontSize: Math.round(canvas.width * 0.05),
        color: "#ffffff",
        align: "center",
        position: "middle",
        presetId: "clean-title",
      },
      label: title,
    });
  }

  edl.duration = cursor;
  edl.meta = {
    ...edl.meta,
    generatedBy: "cloud-ai",
    planSource: plan?.source ?? "transcript",
    brief,
    language,
    summary: String(plan?.summary ?? "").slice(0, 400),
    transcriptChars: Number(plan?.transcriptChars) || 0,
    note:
      plan?.source === "heuristic"
        ? "No speech was detected, so the cut is paced from source durations and detected scenes."
        : "Cut planned from the uploaded audio transcript. Caption timing follows the cut until the worker aligns words.",
  };
  return edl;
}