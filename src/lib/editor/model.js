// Pure clip operations on a FreeCut-shaped timeline (ProjectTimeline).
// Every function returns a new timeline; the editor keeps history snapshots of it.

import { DEFAULT_FPS } from "@/freecut/upstream/shared/timeline/defaults";
import { clampAudioVolumeDb } from "@/freecut/upstream/features/timeline/utils/audio-volume";

export const TEXT_PRESET_IDS = [
  "clean-title", "poster", "outline-pill", "lower-third", "speaker-card", "cinematic",
  "quote", "neon", "headline-stack", "breaking-update", "event-card", "launch-stack", "badge",
];

export function newId(prefix = "item") {
  const random = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${random}`;
}

export function timelineFps(timeline) {
  return timeline?.samara?.fps || DEFAULT_FPS;
}

export function timelineDuration(timeline) {
  return (timeline?.items ?? []).reduce(
    (max, item) => Math.max(max, (item.from ?? 0) + (item.durationInFrames ?? 0)),
    0,
  );
}

export function itemsOnTrack(timeline, trackId) {
  return (timeline?.items ?? [])
    .filter((item) => item.trackId === trackId)
    .sort((a, b) => a.from - b.from);
}

export function sortedTracks(timeline) {
  return [...(timeline?.tracks ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

export function getItem(timeline, itemId) {
  return (timeline?.items ?? []).find((item) => item.id === itemId) ?? null;
}

function withItems(timeline, items, extra = {}) {
  return { ...timeline, ...extra, items, samara: timeline.samara };
}

export function updateItem(timeline, itemId, patch) {
  return withItems(
    timeline,
    (timeline.items ?? []).map((item) => (item.id === itemId ? { ...item, ...patch } : item)),
  );
}

export function setItemVolume(timeline, itemId, db) {
  return updateItem(timeline, itemId, { volume: clampAudioVolumeDb(db) });
}

export function moveItem(timeline, itemId, { trackId, from }, { ripple = false } = {}) {
  const item = getItem(timeline, itemId);
  if (!item) return timeline;
  const targetFrom = Math.max(0, Math.round(from));
  const delta = targetFrom - item.from;
  const nextTrack = trackId ?? item.trackId;

  const items = (timeline.items ?? []).map((candidate) => {
    if (candidate.id === itemId) return { ...candidate, trackId: nextTrack, from: targetFrom };
    const sameTrack = candidate.trackId === item.trackId;
    if (ripple && sameTrack && delta !== 0 && candidate.from >= item.from + item.durationInFrames) {
      return { ...candidate, from: Math.max(0, candidate.from + delta) };
    }
    return candidate;
  });
  return withItems(timeline, items);
}

export function trimItem(timeline, itemId, edge, deltaFrames) {
  const item = getItem(timeline, itemId);
  if (!item) return timeline;
  const speed = item.speed || 1;
  if (edge === "start") {
    const maxDelta = item.durationInFrames - 1;
    const minDelta = -Math.max(0, item.sourceStart ?? 0) / speed;
    const delta = Math.max(Math.round(minDelta), Math.min(Math.round(maxDelta), Math.round(deltaFrames)));
    return updateItem(timeline, itemId, {
      from: Math.max(0, item.from + delta),
      durationInFrames: item.durationInFrames - delta,
      sourceStart: Math.max(0, (item.sourceStart ?? 0) + Math.round(delta * speed)),
      sourceEnd: (item.sourceEnd ?? 0),
    });
  }
  const maxDelta = Math.max(0, (item.sourceDuration ?? Infinity) - (item.sourceEnd ?? 0)) / speed;
  const delta = Math.max(-(item.durationInFrames - 1), Math.min(Math.round(maxDelta) || item.durationInFrames, Math.round(deltaFrames)));
  return updateItem(timeline, itemId, {
    durationInFrames: Math.max(1, item.durationInFrames + delta),
    sourceEnd: (item.sourceStart ?? 0) + Math.round((item.durationInFrames + delta) * speed),
  });
}

export function splitItem(timeline, itemId, frame) {
  const item = getItem(timeline, itemId);
  if (!item) return { timeline, rightId: null };
  const offset = Math.round(frame - item.from);
  if (offset <= 0 || offset >= item.durationInFrames) return { timeline, rightId: null };
  const speed = item.speed || 1;
  const originId = item.originId ?? item.id;
  const leftDuration = offset;
  const rightId = newId("item");

  const left = {
    ...item,
    durationInFrames: leftDuration,
    sourceEnd: (item.sourceStart ?? 0) + Math.round(leftDuration * speed),
    originId,
  };
  const right = {
    ...item,
    id: rightId,
    from: item.from + leftDuration,
    durationInFrames: item.durationInFrames - leftDuration,
    sourceStart: (item.sourceStart ?? 0) + Math.round(leftDuration * speed),
    originId,
    label: item.label,
  };

  const items = (timeline.items ?? []).flatMap((candidate) =>
    candidate.id === itemId ? [left, right] : [candidate],
  );
  const transitions = (timeline.transitions ?? []).map((tr) =>
    tr.leftClipId === itemId ? { ...tr, leftClipId: rightId } : tr,
  );
  return { timeline: withItems(timeline, items, { transitions }), rightId };
}

export function rippleDelete(timeline, itemId) {
  const item = getItem(timeline, itemId);
  if (!item) return timeline;
  const gap = item.durationInFrames;
  const items = (timeline.items ?? [])
    .filter((candidate) => candidate.id !== itemId)
    .map((candidate) =>
      candidate.trackId === item.trackId && candidate.from >= item.from + gap
        ? { ...candidate, from: Math.max(0, candidate.from - gap) }
        : candidate,
    );
  const transitions = (timeline.transitions ?? []).filter(
    (tr) => tr.leftClipId !== itemId && tr.rightClipId !== itemId,
  );
  return withItems(timeline, items, { transitions });
}

export function duplicateItem(timeline, itemId) {
  const item = getItem(timeline, itemId);
  if (!item) return { timeline, newId: null };
  const id = newId("item");
  const copy = { ...item, id, from: item.from + item.durationInFrames, originId: item.originId ?? item.id };
  return { timeline: withItems(timeline, [...(timeline.items ?? []), copy]), newId: id };
}

// Splits a clip at every detected scene boundary that falls inside its source range.
export function cutAtScenes(timeline, itemId, scenes, fps = 30) {
  const item = getItem(timeline, itemId);
  if (!item || item.type === "text") return timeline;
  const speed = item.speed || 1;
  const sourceStart = item.sourceStart ?? 0;
  const sourceEnd = item.sourceEnd ?? sourceStart + item.durationInFrames;
  const cuts = (scenes ?? [])
    .map((seconds) => Math.round((Number(seconds) || 0) * fps))
    .filter((frame) => frame > sourceStart + 1 && frame < sourceEnd - 1)
    .sort((a, b) => a - b);
  if (!cuts.length) return timeline;

  const pieces = [];
  let cursorSource = sourceStart;
  let cursorFrom = item.from;
  let index = 0;
  for (const boundary of [...cuts, sourceEnd]) {
    const duration = Math.max(1, Math.round((boundary - cursorSource) / speed));
    pieces.push({
      ...item,
      id: index === 0 ? item.id : newId("item"),
      from: cursorFrom,
      durationInFrames: duration,
      sourceStart: cursorSource,
      sourceEnd: boundary,
      originId: item.originId ?? item.id,
    });
    cursorSource = boundary;
    cursorFrom += duration;
    index += 1;
  }
  const items = (timeline.items ?? []).flatMap((candidate) => (candidate.id === itemId ? pieces : [candidate]));
  return withItems(timeline, items);
}

export function setTransition(timeline, itemId, durationInFrames) {
  const item = getItem(timeline, itemId);
  if (!item) return timeline;
  const existing = (timeline.transitions ?? []).filter((tr) => tr.rightClipId !== itemId);
  if (!durationInFrames || durationInFrames <= 0) {
    return withItems(timeline, timeline.items ?? [], { transitions: existing });
  }
  const left = itemsOnTrack(timeline, item.trackId).filter((i) => i.from < item.from).pop();
  if (!left) return timeline;
  const transition = {
    id: `tr-${left.id}-${item.id}`,
    type: "crossfade",
    presentation: "dissolve",
    timing: "ease-in-out",
    leftClipId: left.id,
    rightClipId: item.id,
    trackId: item.trackId,
    durationInFrames: Math.max(1, Math.round(durationInFrames)),
    alignment: "center",
  };
  return withItems(timeline, timeline.items ?? [], { transitions: [...existing, transition] });
}

export function transitionFor(timeline, itemId) {
  return (timeline?.transitions ?? []).find((tr) => tr.rightClipId === itemId) ?? null;
}

export function addTrack(timeline, kind = "video") {
  const tracks = timeline?.tracks ?? [];
  const isAudio = kind === "audio";
  const baseOrder = isAudio
    ? Math.max(0, ...tracks.filter((t) => t.kind === "audio").map((t) => t.order ?? 0)) + 1
    : Math.min(99, ...tracks.filter((t) => t.kind !== "audio").map((t) => t.order ?? 0)) - 1;
  const track = {
    id: newId(isAudio ? "a" : "v"),
    name: `${isAudio ? "A" : "V"}${tracks.length + 1}`,
    kind: isAudio ? "audio" : "video",
    samaraKind: isAudio ? "audio" : kind === "text" ? "text" : "video",
    height: 100,
    locked: false,
    visible: true,
    muted: false,
    solo: false,
    volume: 0,
    order: baseOrder,
  };
  return { ...timeline, tracks: [...tracks, track] };
}

export function toggleTrack(timeline, trackId, field) {
  return {
    ...timeline,
    tracks: (timeline.tracks ?? []).map((track) =>
      track.id === trackId ? { ...track, [field]: !track[field] } : track,
    ),
  };
}

export function addClipFromMedia(timeline, { media, trackId, atFrame = 0, fps = 30 }) {
  const track = (timeline.tracks ?? []).find((t) => t.id === trackId);
  const isAudio = track?.kind === "audio" || media.kind === "audio";
  const sourceFrames = Math.max(1, Math.round((media.duration_seconds || 5) * fps));
  const ordered = sortedTracks(timeline);
  const targetTrack =
    trackId ??
    (isAudio
      ? ordered.find((track) => track.kind === "audio")?.id
      : ordered.find((track) => track.samaraKind === "video" && track.kind !== "audio")?.id ??
        ordered.find((track) => track.kind !== "audio")?.id);
  if (!targetTrack) return timeline;

  const item = {
    id: newId("item"),
    trackId: targetTrack,
    from: Math.max(0, Math.round(atFrame)),
    durationInFrames: sourceFrames,
    label: media.name,
    type: isAudio ? "audio" : media.kind === "image" ? "image" : "video",
    mediaId: media.id,
    src: media.file_uri,
    sourceStart: 0,
    sourceEnd: sourceFrames,
    sourceDuration: sourceFrames,
    sourceFps: media.fps || fps,
    speed: 1,
    volume: 0,
    waveformData: media.waveform ?? undefined,
    transform: { x: 0, y: 0, width: timeline.samara?.canvas?.width ?? 1920, height: timeline.samara?.canvas?.height ?? 1080, rotation: 0, opacity: 1 },
  };
  return withItems(timeline, [...(timeline.items ?? []), item]);
}

export function addTextItem(timeline, { trackId, atFrame = 0, text = "Text", presetId = "clean-title", fps = 30, role = "title" }) {
  const overlayTrack = trackId ?? sortedTracks(timeline).find((t) => t.samaraKind === "text")?.id ?? sortedTracks(timeline)[0]?.id;
  if (!overlayTrack) return timeline;
  const canvas = timeline.samara?.canvas ?? { width: 1920, height: 1080 };
  const item = {
    id: newId("text"),
    trackId: overlayTrack,
    from: Math.max(0, Math.round(atFrame)),
    durationInFrames: Math.round(fps * 4),
    label: text.slice(0, 40),
    type: "text",
    text,
    textRole: role === "caption" ? "caption" : undefined,
    textStylePresetId: presetId,
    textSpans: [{ text, fontSize: Math.round(canvas.width * (role === "caption" ? 0.028 : 0.045)), color: "#ffffff" }],
    textAlign: "center",
    textVerticalAlign: role === "caption" ? "bottom" : "middle",
    transform: { x: 0, y: 0, rotation: 0, opacity: 1 },
  };
  if (role === "caption") {
    item.captionSource = { type: "ai-captions", clipId: item.id, mediaId: "" };
  }
  return withItems(timeline, [...(timeline.items ?? []), item]);
}

export function captionItems(timeline) {
  return (timeline?.items ?? [])
    .filter((item) => item.type === "text" && item.textRole === "caption")
    .sort((a, b) => a.from - b.from);
}

export function syncCaptionsToEdl(timeline) {
  const captions = captionItems(timeline).map((item) => ({
    id: `cap-${item.id}`,
    clipId: item.id,
    start: item.from,
    end: item.from + item.durationInFrames,
    text: item.text ?? "",
    language: item.captionLanguage ?? timeline.samara?.meta?.captionLanguage ?? "en",
    style: {
      fontFamily: item.textSpans?.[0]?.fontFamily,
      fontSize: item.textSpans?.[0]?.fontSize,
      color: item.textSpans?.[0]?.color,
      align: item.textAlign,
      position: item.textVerticalAlign,
      presetId: item.textStylePresetId,
    },
  }));
  return { ...timeline, samara: { ...timeline.samara, captions } };
}

// Minimal SRT reader for caption import (SRT only; VTT is reported by the caller).
export function parseSrt(text, fps = 30, trackId) {
  const blocks = String(text || "")
    .replace(/\r/g, "")
    .split(/\n\n+/)
    .map((block) => block.trim())
    .filter(Boolean);
  const timeToFrames = (value) => {
    const match = value.match(/(\d+):(\d+):(\d+)[,.](\d+)/);
    if (!match) return null;
    const [, h, m, s, ms] = match;
    const seconds = Number(h) * 3600 + Number(m) * 60 + Number(s) + Number(ms.padEnd(3, "0")) / 1000;
    return Math.round(seconds * fps);
  };
  const captions = [];
  for (const block of blocks) {
    const lines = block.split("\n");
    const timeLineIndex = lines.findIndex((line) => line.includes("-->"));
    if (timeLineIndex === -1) continue;
    const [rawStart, rawEnd] = lines[timeLineIndex].split("-->").map((part) => part.trim());
    const start = timeToFrames(rawStart);
    const end = timeToFrames(rawEnd);
    if (start == null || end == null || end <= start) continue;
    captions.push({ start, end, text: lines.slice(timeLineIndex + 1).join("\n").trim() });
  }
  if (!captions.length) return null;
  const items = captions.map((caption) => ({
    id: newId("cap"),
    trackId,
    from: caption.start,
    durationInFrames: Math.max(1, caption.end - caption.start),
    label: caption.text.slice(0, 40),
    type: "text",
    text: caption.text,
    textRole: "caption",
    textStylePresetId: "clean-title",
    textSpans: [{ text: caption.text, fontSize: 40, color: "#ffffff" }],
    textAlign: "center",
    textVerticalAlign: "bottom",
    transform: { x: 0, y: 0, rotation: 0, opacity: 1 },
    captionSource: { type: "subtitle-import", clipId: "", mediaId: "", format: "srt", importedAt: Date.now() },
  }));
  return items;
}

export function parseTimecode(value, fps = 30) {
  if (typeof value === "number" && Number.isFinite(value)) return Math.max(0, Math.round(value * fps));
  const parts = String(value ?? "").trim().split(":").map(Number);
  if (parts.some((n) => Number.isNaN(n))) return 0;
  const seconds = parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts.length === 2 ? parts[0] * 60 + parts[1] : parts[0];
  return Math.max(0, Math.round(seconds * fps));
}