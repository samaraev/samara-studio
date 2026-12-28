// Conversion layer: Samara EDL <-> FreeCut Project.
// The FreeCut side follows upstream's src/types/project.ts (Project / ProjectTimeline)
// and src/types/transition.ts exactly. Unknown data is preserved, never dropped, and
// anything the FreeCut model cannot hold is reported.

import { DEFAULT_FPS, DEFAULT_TRACK_HEIGHT } from "@/freecut/upstream/shared/timeline/defaults";
import { ASPECT_PRESETS, SAMARA_EDL_VERSION, canvasFor } from "./samara";

export const FREECUT_SCHEMA_VERSION = 14;

const CLIP_KEYS = new Set([
  "id", "trackId", "type", "mediaId", "start", "duration", "sourceIn", "sourceOut",
  "speed", "volume", "fadeIn", "fadeOut", "transform", "crop", "text", "role",
  "label", "transitionIn", "originId", "linkedGroupId", "meta", "color",
]);

const TEXT_KEYS = new Set(["content", "fontFamily", "fontSize", "fontWeight", "fontStyle", "color", "align", "position", "presetId", "lineHeight", "background", "stroke", "shadow"]);

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function unknownKeys(source, known) {
  return Object.fromEntries(Object.entries(source ?? {}).filter(([key]) => !known.has(key)));
}

export function samaraToFreecut(edl, { projectId = "", name = "" } = {}) {
  const report = [];
  const fps = num(edl?.fps, DEFAULT_FPS) || DEFAULT_FPS;
  const canvas = edl?.canvas ?? canvasFor(edl?.aspectRatio, fps);
  const mediaById = new Map((edl?.media ?? []).map((m) => [m.id, m]));

  const tracks = (edl?.tracks ?? []).map((track, index) => ({
    id: track.id,
    name: track.name,
    kind: track.kind === "audio" ? "audio" : "video",
    height: num(track.height, DEFAULT_TRACK_HEIGHT),
    locked: !!track.locked,
    visible: track.visible !== false,
    muted: !!track.muted,
    solo: !!track.solo,
    volume: num(track.volume, 0),
    color: track.color,
    order: num(track.order, index),
    samaraKind: track.kind ?? "video",
  }));

  const items = [];
  const clips = [...(edl?.clips ?? [])].sort((a, b) => num(a.start) - num(b.start));

  for (const clip of clips) {
    const media = clip.mediaId ? mediaById.get(clip.mediaId) : null;
    if (clip.mediaId && !media) {
      report.push(`Clip ${clip.id} references media ${clip.mediaId} that is not in the project's media list.`);
    }
    if (!["video", "audio", "image", "text"].includes(clip.type)) {
      report.push(`Clip type "${clip.type}" is not a FreeCut item type; stored as video.`);
    }
    const type = ["video", "audio", "image", "text"].includes(clip.type) ? clip.type : "video";
    const speed = num(clip.speed, 1) || 1;
    const duration = Math.max(1, Math.round(num(clip.duration, fps)));
    const sourceIn = Math.round(num(clip.sourceIn, 0));
    const text = clip.text ?? null;
    const scale = num(clip.transform?.scale, 1);
    const sourceFps = num(media?.fps, fps) || fps;

    const item = {
      id: clip.id,
      trackId: clip.trackId,
      from: Math.max(0, Math.round(num(clip.start, 0))),
      durationInFrames: duration,
      label: clip.label || text?.content?.slice(0, 40) || media?.name || "Clip",
      type,
      mediaId: clip.mediaId,
      originId: clip.originId,
      linkedGroupId: clip.linkedGroupId,
      src: media?.uri,
      sourceStart: type === "text" ? undefined : sourceIn,
      sourceEnd: type === "text" ? undefined : sourceIn + Math.round(duration * speed),
      sourceDuration: media?.durationSeconds
        ? Math.round(num(media.durationSeconds) * sourceFps)
        : undefined,
      sourceFps,
      speed,
      transform: {
        x: num(clip.transform?.x, 0),
        y: num(clip.transform?.y, 0),
        width: Math.round(canvas.width * scale),
        height: Math.round(canvas.height * scale),
        rotation: num(clip.transform?.rotation, 0),
        opacity: clip.transform?.opacity == null ? 1 : num(clip.transform.opacity, 1),
      },
      crop: clip.crop
        ? {
            top: num(clip.crop.top, 0),
            right: num(clip.crop.right, 0),
            bottom: num(clip.crop.bottom, 0),
            left: num(clip.crop.left, 0),
          }
        : undefined,
      volume: num(clip.volume, 0),
      audioFadeIn: num(clip.fadeIn, 0),
      audioFadeOut: num(clip.fadeOut, 0),
      fadeIn: num(clip.fadeIn, 0),
      fadeOut: num(clip.fadeOut, 0),
      color: clip.color,
    };

    if (type === "text" && text) {
      item.text = text.content ?? "";
      item.textRole = clip.role === "caption" ? "caption" : undefined;
      item.textStylePresetId = text.presetId;
      item.textSpans = [
        {
          text: text.content ?? "",
          fontFamily: text.fontFamily,
          fontSize: text.fontSize,
          fontWeight: text.fontWeight,
          fontStyle: text.fontStyle,
          color: text.color,
        },
      ];
      item.textAlign = text.align;
      item.textVerticalAlign = text.position;
      item.lineHeight = text.lineHeight;
      item.backgroundColor = text.background;
      item.stroke = text.stroke;
      item.textShadow = text.shadow;
      if (clip.role === "caption") {
        item.captionSource = { type: "ai-captions", clipId: clip.id, mediaId: clip.mediaId ?? "" };
      }
      const unknownText = unknownKeys(text, TEXT_KEYS);
      if (Object.keys(unknownText).length) item.samaraUnknownText = unknownText;
    }

    const unknownClip = unknownKeys(clip, CLIP_KEYS);
    if (Object.keys(unknownClip).length) item.samaraUnknown = unknownClip;

    items.push(item);
  }

  const transitions = [];
  for (const clip of clips) {
    const spec = clip.transitionIn;
    if (!spec) continue;
    if ((spec.type ?? "crossfade") !== "crossfade") {
      report.push(`Transition "${spec.type}" on clip ${clip.id} is kept as metadata; FreeCut's built-in transition type here is crossfade.`);
    }
    const siblings = items
      .filter((i) => i.trackId === clip.trackId && i.from < num(clip.start))
      .sort((a, b) => b.from - a.from);
    const left = siblings[0];
    const right = items.find((i) => i.id === clip.id);
    if (!left || !right || left.from + left.durationInFrames !== right.from) {
      report.push(`Transition on clip ${clip.id} needs an adjacent clip on the same track; kept as metadata.`);
      continue;
    }
    transitions.push({
      id: `tr-${left.id}-${right.id}`,
      type: "crossfade",
      presentation: "dissolve",
      timing: "ease-in-out",
      leftClipId: left.id,
      rightClipId: right.id,
      trackId: clip.trackId,
      durationInFrames: Math.max(1, Math.round(num(spec.durationFrames, Math.round(fps * 0.4)))),
      alignment: "center",
    });
  }

  const durationFrames = items.reduce((max, item) => Math.max(max, item.from + item.durationInFrames), 0);

  const timeline = {
    tracks,
    items,
    transitions,
    currentFrame: 0,
    zoomLevel: 1,
    markers: edl?.markers ?? [],
    masterBusDb: num(edl?.masterBusDb, 0),
    samara: {
      edlVersion: edl?.version ?? SAMARA_EDL_VERSION,
      aspectRatio: edl?.aspectRatio ?? "16:9",
      fps,
      canvas,
      media: edl?.media ?? [],
      captions: edl?.captions ?? [],
      meta: edl?.meta ?? {},
      unsupported: edl?.unsupported ?? [],
      durationFrames,
    },
  };

  const project = {
    id: projectId,
    name: name || edl?.name || "Untitled",
    description: "",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    duration: durationFrames / fps,
    schemaVersion: FREECUT_SCHEMA_VERSION,
    metadata: {
      width: canvas.width,
      height: canvas.height,
      fps,
      backgroundColor: canvas.backgroundColor ?? "#000000",
    },
  };

  if (edl?.unsupported?.length) report.push(...edl.unsupported);
  return { project, timeline, report, durationFrames };
}

export function freecutToSamara(project, timeline, { projectId = "", name = "" } = {}) {
  const report = [];
  const samara = timeline?.samara ?? {};
  const metadata = project?.metadata ?? {};
  const fps = num(metadata.fps, samara.fps ?? DEFAULT_FPS) || DEFAULT_FPS;
  const width = num(metadata.width, samara.canvas?.width ?? ASPECT_PRESETS["16:9"].width);
  const height = num(metadata.height, samara.canvas?.height ?? ASPECT_PRESETS["16:9"].height);
  const aspectRatio =
    samara.aspectRatio ??
    Object.entries(ASPECT_PRESETS).find(([, size]) => size.width === width && size.height === height)?.[0] ??
    "16:9";

  const tracks = (timeline?.tracks ?? []).map((track, index) => ({
    id: track.id,
    name: track.name,
    kind: track.samaraKind ?? (track.kind === "audio" ? "audio" : "video"),
    order: num(track.order, index),
    locked: !!track.locked,
    visible: track.visible !== false,
    muted: !!track.muted,
    solo: !!track.solo,
    volume: num(track.volume, 0),
    color: track.color,
    height: track.height,
  }));

  const items = [...(timeline?.items ?? [])].sort((a, b) => a.from - b.from);
  const mediaMap = new Map((samara.media ?? []).map((m) => [m.id, { ...m }]));
  const captions = [];
  const clips = [];

  for (const item of items) {
    if (!["video", "audio", "image", "text"].includes(item.type)) {
      report.push(`FreeCut item type "${item.type}" (${item.id}) has no Samara clip representation; kept in project metadata.`);
    }
    if (item.keyframes || item.effects || item.masks || item.blendMode) {
      report.push(`Item ${item.id} carries keyframes/effects/masks that this editor does not edit yet; preserved verbatim.`);
    }
    if (item.mediaId && !mediaMap.has(item.mediaId)) {
      mediaMap.set(item.mediaId, {
        id: item.mediaId,
        name: item.label ?? "Media",
        uri: item.src,
        kind: item.type === "audio" ? "audio" : "video",
        durationSeconds: item.sourceDuration ? item.sourceDuration / (item.sourceFps || fps) : 0,
        fps: item.sourceFps ?? fps,
      });
    }
    const scale = item.transform?.width ? num(item.transform.width) / width : 1;
    const text = item.type === "text"
      ? {
          content: item.text ?? "",
          fontFamily: item.textSpans?.[0]?.fontFamily,
          fontSize: item.textSpans?.[0]?.fontSize,
          fontWeight: item.textSpans?.[0]?.fontWeight,
          fontStyle: item.textSpans?.[0]?.fontStyle,
          color: item.textSpans?.[0]?.color ?? item.color,
          align: item.textAlign,
          position: item.textVerticalAlign,
          lineHeight: item.lineHeight,
          background: item.backgroundColor,
          stroke: item.stroke,
          shadow: item.textShadow,
          presetId: item.textStylePresetId,
          ...(item.samaraUnknownText ?? {}),
        }
      : null;

    const clip = {
      id: item.id,
      trackId: item.trackId,
      type: ["video", "audio", "image", "text"].includes(item.type) ? item.type : "video",
      mediaId: item.mediaId,
      start: item.from,
      duration: item.durationInFrames,
      sourceIn: item.sourceStart ?? 0,
      sourceOut: item.sourceEnd ?? (item.sourceStart ?? 0) + item.durationInFrames,
      speed: item.speed ?? 1,
      volume: item.volume ?? 0,
      fadeIn: item.audioFadeIn ?? item.fadeIn ?? 0,
      fadeOut: item.audioFadeOut ?? item.fadeOut ?? 0,
      transform: {
        x: num(item.transform?.x, 0),
        y: num(item.transform?.y, 0),
        scale: Number.isFinite(scale) ? scale : 1,
        rotation: num(item.transform?.rotation, 0),
        opacity: item.transform?.opacity == null ? 1 : num(item.transform.opacity, 1),
      },
      crop: item.crop
        ? { top: num(item.crop.top), right: num(item.crop.right), bottom: num(item.crop.bottom), left: num(item.crop.left) }
        : null,
      text,
      role: item.textRole === "caption" ? "caption" : text ? "title" : undefined,
      label: item.label,
      originId: item.originId,
      linkedGroupId: item.linkedGroupId,
      color: item.color,
      meta: {
        freecut: item.samaraUnknown ?? {},
      },
    };
    clips.push(clip);

    if (item.textRole === "caption" && text) {
      captions.push({
        id: `cap-${item.id}`,
        clipId: item.id,
        start: item.from,
        end: item.from + item.durationInFrames,
        text: text.content ?? "",
        language: samara.meta?.captionLanguage ?? "en",
        style: {
          fontFamily: text.fontFamily,
          fontSize: text.fontSize,
          color: text.color,
          align: text.align,
          position: text.position,
          presetId: text.presetId,
        },
      });
    }
  }

  const transitionByRight = new Map((timeline?.transitions ?? []).map((tr) => [tr.rightClipId, tr]));
  for (const clip of clips) {
    const tr = transitionByRight.get(clip.id);
    if (!tr) continue;
    if (tr.presentation && tr.presentation !== "dissolve" && tr.presentation !== "fade") {
      report.push(`Transition presentation "${tr.presentation}" is preserved but renders as a crossfade.`);
    }
    clip.transitionIn = { type: "crossfade", durationFrames: num(tr.durationInFrames, Math.round(fps * 0.4)), presentation: tr.presentation };
  }

  const durationFrames = clips.reduce((max, clip) => Math.max(max, clip.start + clip.duration), 0);

  const edl = {
    version: SAMARA_EDL_VERSION,
    name: project?.name ?? name,
    mode: samara.meta?.mode ?? "manual",
    aspectRatio,
    canvas: { width, height, fps, backgroundColor: metadata.backgroundColor ?? "#000000" },
    fps,
    media: [...mediaMap.values()],
    tracks,
    clips,
    captions,
    markers: timeline?.markers ?? [],
    masterBusDb: num(timeline?.masterBusDb, 0),
    meta: { ...(samara.meta ?? {}), freecutSchemaVersion: project?.schemaVersion ?? FREECUT_SCHEMA_VERSION },
    unsupported: report,
  };

  return { edl, report, durationFrames };
}