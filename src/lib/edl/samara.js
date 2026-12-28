// Samara canonical edit format (EDL). The authoritative project data — FreeCut's
// ProjectTimeline is derived from it and converted back, never the other way round.

export const SAMARA_EDL_VERSION = 1;

export const ASPECT_PRESETS = {
  "16:9": { width: 1920, height: 1080 },
  "9:16": { width: 1080, height: 1920 },
  "1:1": { width: 1080, height: 1080 },
  "4:5": { width: 1080, height: 1350 },
};

export const CONTENT_TYPES = ["social", "interview", "course", "event"];

export function canvasFor(aspectRatio, fps = 30) {
  const size = ASPECT_PRESETS[aspectRatio] ?? ASPECT_PRESETS["16:9"];
  return { ...size, fps, backgroundColor: "#000000" };
}

export function createEmptyEdl({ name = "", aspectRatio = "16:9", fps = 30, mode = "manual" } = {}) {
  const canvas = canvasFor(aspectRatio, fps);
  return {
    version: SAMARA_EDL_VERSION,
    name,
    mode,
    aspectRatio,
    canvas,
    fps,
    media: [],
    tracks: [
      { id: "v2", name: "Overlay", kind: "text", order: 0, locked: false, visible: true, muted: false },
      { id: "v1", name: "Main video", kind: "video", order: 1, locked: false, visible: true, muted: false },
      { id: "a1", name: "Audio", kind: "audio", order: 2, locked: false, visible: true, muted: false },
    ],
    clips: [],
    captions: [],
    markers: [],
    meta: {},
    unsupported: [],
  };
}

export function framesFromSeconds(seconds, fps = 30) {
  return Math.max(0, Math.round((Number(seconds) || 0) * (fps || 30)));
}

export function secondsFromFrames(frames, fps = 30) {
  return (Number(frames) || 0) / (fps || 30);
}

export function edlDurationFrames(edl) {
  return (edl?.clips ?? []).reduce(
    (max, clip) => Math.max(max, (clip.start ?? 0) + (clip.duration ?? 0)),
    0,
  );
}

/**
 * The test worker's edit planner. It is a deterministic cutter, not AI analysis:
 * it trims the uploaded sources into a paced sequence, adds a title and a lower
 * third from the brief, and never invents transcriptions. Jobs produced this way
 * are stored with engine = 'test' and rendered/simulated flags.
 */
export function createDemoEdl({ media = [], brief = "", aspectRatio = "16:9", fps = 30, language = "en" } = {}) {
  const edl = createEmptyEdl({ aspectRatio, fps, mode: "ai" });
  const canvas = edl.canvas;
  const videos = media.filter((m) => m.kind !== "audio");
  const audioOnly = media.filter((m) => m.kind === "audio");

  edl.media = media.map((m) => ({
    id: m.id,
    name: m.name,
    uri: m.file_uri,
    kind: m.kind ?? "video",
    durationSeconds: m.duration_seconds ?? 0,
    fps: m.fps ?? fps,
    width: m.width,
    height: m.height,
  }));

  if (!videos.length) {
    edl.unsupported.push("No video sources: the edit contains audio only.");
  }

  const targetSeconds = aspectRatio === "9:16" ? 45 : 60;
  const segmentSeconds = 6;
  let cursor = 0;
  let clipIndex = 0;

  for (const asset of videos) {
    const sourceFrames = framesFromSeconds(asset.duration_seconds, fps);
    if (sourceFrames < fps) continue;
    let sourceCursor = Math.min(sourceFrames - fps, Math.round(sourceFrames * 0.08));
    while (cursor < framesFromSeconds(targetSeconds, fps) && sourceCursor + fps < sourceFrames) {
      const available = sourceFrames - sourceCursor;
      const duration = Math.min(framesFromSeconds(segmentSeconds, fps), available - 1);
      if (duration < fps) break;
      const id = `demo-v1-${clipIndex++}`;
      edl.clips.push({
        id,
        trackId: "v1",
        type: "video",
        mediaId: asset.id,
        start: cursor,
        duration,
        sourceIn: sourceCursor,
        sourceOut: sourceCursor + duration,
        speed: 1,
        volume: 0,
        transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
        transitionIn: cursor > 0 ? { type: "crossfade", durationFrames: Math.round(fps * 0.4) } : null,
        label: asset.name,
      });
      cursor += duration;
      sourceCursor += duration;
    }
  }

  const title = (brief || "").trim().split(/[.!?\n]/)[0]?.slice(0, 64) || edl.name || "Samara Studio";
  edl.clips.push({
    id: "demo-title",
    trackId: "v2",
    type: "text",
    start: 0,
    duration: framesFromSeconds(3, fps),
    role: "title",
    text: { content: title, fontSize: Math.round(canvas.width * 0.055), color: "#ffffff", align: "center", position: "middle", presetId: "clean-title" },
    label: title,
  });
  if (brief) {
    edl.clips.push({
      id: "demo-lower-third",
      trackId: "v2",
      type: "text",
      start: framesFromSeconds(3.5, fps),
      duration: framesFromSeconds(4, fps),
      role: "title",
      text: {
        content: brief.slice(0, 90),
        fontSize: Math.round(canvas.width * 0.022),
        color: "#ffffff",
        align: "left",
        position: "bottom",
        presetId: "lower-third",
      },
      label: "Lower third",
    });
  }

  const audioSource = audioOnly[0] ?? videos[0];
  if (audioSource && cursor > 0) {
    edl.clips.push({
      id: "demo-a1",
      trackId: "a1",
      type: "audio",
      mediaId: audioSource.id,
      start: 0,
      duration: cursor,
      sourceIn: 0,
      sourceOut: cursor,
      volume: 0,
      fadeIn: 0.5,
      fadeOut: 0.8,
      label: audioSource.name,
    });
  }

  edl.duration = cursor;
  edl.meta = {
    generatedBy: "test-worker",
    simulated: true,
    brief,
    language,
    note: "Deterministic demo cut. Transcription and semantic analysis require the production worker.",
  };
  return edl;
}