// The customer's editing preferences: one versioned shape shared by the create flow, the server
// validator, the brief the local engine reads, and the tests.
//
// Every leaf carries a capability:
//   applied - the pipeline acts on it deterministically.
//   guided  - it is written into the brief the AI edit follows, so results can vary.
//   planned - the local engine does not implement it yet. It is shown as coming soon, neutralised
//             in storage and never sent to the engine as a promise.
//
// Nothing here touches the network, the clock or the database.

import { PRESETS, presetById, settingsForPreset } from "./presets.js";

export const SETTINGS_VERSION = 2;

export const APPLIED = "applied";
export const GUIDED = "guided";
export const PLANNED = "planned";

export const ASPECTS = ["9:16", "16:9", "1:1", "4:5"];
export const RESOLUTIONS = ["1080p", "4k"];
export const CAPTION_STYLES = ["bold-pop", "clean", "highlight", "cinematic"];
export const CAPTION_POSITIONS = ["bottom", "center", "top"];
export const CUTTING = ["smart", "fast", "balanced", "storytelling"];
export const PACING = ["slow", "normal", "energetic"];
export const ZOOM = ["none", "subtle", "slow", "punch"];
export const MOTION = ["none", "subtle", "auto", "cinematic"];
export const MUSIC = ["none", "upbeat", "ambient", "cinematic", "minimal"];
export const TRANSITIONS = ["cut", "crossfade", "smooth", "whip"];

// What the local pipeline actually does today. A leaf missing here is treated as planned.
export const CAPABILITIES = {
  "captions.enabled": GUIDED,
  "captions.style": PLANNED,
  "captions.color": PLANNED,
  "captions.size": PLANNED,
  "captions.position": PLANNED,
  "captions.dynamic": PLANNED,
  "captions.highlight": PLANNED,
  "captions.emoji": PLANNED,
  "video.cutting": GUIDED,
  "video.pacing": GUIDED,
  "video.hook": GUIDED,
  "video.removeSilences": GUIDED,
  "video.zoom": PLANNED,
  "video.motion": PLANNED,
  "video.aspect": APPLIED,
  "video.resolution": APPLIED,
  "audio.cleanup": PLANNED,
  "audio.enhance": PLANNED,
  "audio.music": PLANNED,
  "audio.sfx": PLANNED,
  "audio.musicVolume": PLANNED,
  "audio.voiceVolume": PLANNED,
  "visual.transitions": PLANNED,
  "visual.mediaCards": PLANNED,
  "visual.images": PLANNED,
  "visual.callouts": PLANNED,
  "visual.titles": PLANNED,
  "visual.brandColor": PLANNED,
};

// Neutral values for everything the engine ignores, so a stored setting never claims an effect
// that will not happen. 4K is handled by value, below.
const NEUTRAL = {
  "captions.style": "clean",
  "captions.color": "#ffffff",
  "captions.size": 100,
  "captions.position": "bottom",
  "captions.dynamic": false,
  "captions.highlight": false,
  "captions.emoji": false,
  "video.zoom": "none",
  "video.motion": "none",
  "audio.cleanup": false,
  "audio.enhance": false,
  "audio.music": "none",
  "audio.sfx": false,
  "audio.musicVolume": 0,
  "audio.voiceVolume": 100,
  "visual.transitions": "cut",
  "visual.mediaCards": false,
  "visual.images": false,
  "visual.callouts": false,
  "visual.titles": false,
  "visual.brandColor": "#d69d5c",
};

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function getPath(target, path) {
  return path.split(".").reduce((node, key) => (node == null ? undefined : node[key]), target);
}

function setPath(target, path, value) {
  const keys = path.split(".");
  let node = target;
  for (const key of keys.slice(0, -1)) {
    if (!node[key] || typeof node[key] !== "object") node[key] = {};
    node = node[key];
  }
  node[keys[keys.length - 1]] = value;
}

export function capabilityOf(path, value) {
  if (path === "video.resolution") return value === "4k" ? PLANNED : APPLIED;
  return CAPABILITIES[path] ?? PLANNED;
}

export function isSupported(path, value) {
  return capabilityOf(path, value) !== PLANNED;
}

// Every leaf of a settings object, as dotted paths.
export function leafPaths(settings, prefix = "") {
  const paths = [];
  for (const [key, value] of Object.entries(settings ?? {})) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) paths.push(...leafPaths(value, path));
    else if (key !== "version") paths.push(path);
  }
  return paths;
}

function bool(value, fallback) {
  return typeof value === "boolean" ? value : fallback;
}

function integer(value, min, max, fallback) {
  const parsed = Math.round(Number(value));
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function oneOf(value, allowed, fallback) {
  return allowed.includes(value) ? value : fallback;
}

function hex(value, fallback) {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : fallback;
}

// Planned leaves are always stored at their neutral value, so nothing the engine ignores can look
// like a choice the customer made.
function neutralisePlanned(settings) {
  for (const [path, value] of Object.entries(NEUTRAL)) setPath(settings, path, value);
  settings.video.resolution = "1080p";
  return settings;
}

function neutralise(settings) {
  const next = clone(settings ?? {});
  next.video = next.video ?? {};
  if (typeof next.video.removeSilences !== "boolean") next.video.removeSilences = true;
  next.version = SETTINGS_VERSION;
  return neutralisePlanned(next);
}

// The full, valid shape. Unknown values fall back to the preset's supported defaults, so a stored
// record can never hold a setting the pipeline would silently ignore.
export function normaliseSettings(input = {}, { presetId = PRESETS[0].id } = {}) {
  const base = neutralise(settingsForPreset(presetId));
  const source = input && typeof input === "object" ? input : {};
  const group = (name) => (source[name] && typeof source[name] === "object" ? source[name] : {});
  const captions = group("captions");
  const video = group("video");
  const audio = group("audio");
  const visual = group("visual");

  return neutralisePlanned({
    version: SETTINGS_VERSION,
    captions: {
      enabled: bool(captions.enabled, base.captions.enabled),
      style: oneOf(captions.style, CAPTION_STYLES, base.captions.style),
      color: hex(captions.color, base.captions.color),
      size: integer(captions.size, 60, 140, base.captions.size),
      position: oneOf(captions.position, CAPTION_POSITIONS, base.captions.position),
      dynamic: bool(captions.dynamic, base.captions.dynamic),
      highlight: bool(captions.highlight, base.captions.highlight),
      emoji: bool(captions.emoji, base.captions.emoji),
    },
    video: {
      cutting: oneOf(video.cutting, CUTTING, base.video.cutting),
      pacing: oneOf(video.pacing, PACING, base.video.pacing),
      hook: bool(video.hook, base.video.hook),
      removeSilences: bool(video.removeSilences, base.video.removeSilences),
      zoom: oneOf(video.zoom, ZOOM, base.video.zoom),
      motion: oneOf(video.motion, MOTION, base.video.motion),
      aspect: oneOf(video.aspect, ASPECTS, base.video.aspect),
      resolution: video.resolution === "4k" ? "1080p" : oneOf(video.resolution, RESOLUTIONS, base.video.resolution),
    },
    audio: {
      cleanup: bool(audio.cleanup, base.audio.cleanup),
      enhance: bool(audio.enhance, base.audio.enhance),
      music: oneOf(audio.music, MUSIC, base.audio.music),
      sfx: bool(audio.sfx, base.audio.sfx),
      musicVolume: integer(audio.musicVolume, 0, 100, base.audio.musicVolume),
      voiceVolume: integer(audio.voiceVolume, 0, 100, base.audio.voiceVolume),
    },
    visual: {
      transitions: oneOf(visual.transitions, TRANSITIONS, base.visual.transitions),
      mediaCards: bool(visual.mediaCards, base.visual.mediaCards),
      images: bool(visual.images, base.visual.images),
      callouts: bool(visual.callouts, base.visual.callouts),
      titles: bool(visual.titles, base.visual.titles),
      brandColor: hex(visual.brandColor, base.visual.brandColor),
    },
  });
}

export function defaultSettings(presetId = PRESETS[0].id) {
  return normaliseSettings(settingsForPreset(presetId), { presetId });
}

// Only the leaves the pipeline honours. This is what a brief or a payload may promise.
export function engineSettings(settings) {
  const normalised = normaliseSettings(settings);
  const output = {};
  for (const path of leafPaths(normalised)) {
    const value = getPath(normalised, path);
    if (capabilityOf(path, value) === PLANNED) continue;
    setPath(output, path, value);
  }
  return output;
}

// The one-line-per-topic brief the local planner reads. It never mentions a planned option.
export function settingsBrief(presetId, settings) {
  const normalised = normaliseSettings(settings, { presetId });
  const lines = [
    `Preset: ${presetId}`,
    `Aspect: ${normalised.video.aspect} at ${normalised.video.resolution}`,
    `Cutting: ${normalised.video.cutting}, pacing ${normalised.video.pacing}`,
    `Captions: ${normalised.captions.enabled ? "on, one short line per segment" : "off"}`,
  ];
  if (normalised.video.removeSilences) lines.push("Remove silences, filler words and repeated takes.");
  if (normalised.video.hook) lines.push("Open with a strong hook in the first two seconds.");
  return lines.join("\n");
}

// A compact, display-ready description of the choices. Only supported leaves are listed.
export function summariseSettings(presetId, settings) {
  const normalised = normaliseSettings(settings, { presetId });
  return [
    { id: "style", labelKey: "flow.sum.style", valueKey: presetById(presetId).labelKey },
    { id: "format", labelKey: "flow.sum.format", value: normalised.video.aspect },
    { id: "resolution", labelKey: "flow.sum.resolution", value: normalised.video.resolution === "4k" ? "4K" : "1080p" },
    { id: "captions", labelKey: "flow.sum.captions", valueKey: normalised.captions.enabled ? "flow.value.on" : "flow.value.off" },
    { id: "cutting", labelKey: "flow.sum.cutting", valueKey: `flow.value.${normalised.video.cutting}` },
    { id: "pacing", labelKey: "flow.sum.pacing", valueKey: `flow.value.${normalised.video.pacing}` },
    { id: "hook", labelKey: "flow.sum.hook", valueKey: normalised.video.hook ? "flow.value.on" : "flow.value.off" },
    { id: "silence", labelKey: "flow.sum.silence", valueKey: normalised.video.removeSilences ? "flow.value.on" : "flow.value.off" },
  ];
}

// The frozen copy taken when processing starts. A running job never reads the live project again.
export function settingsSnapshot(settings, { presetId, projectVersion = 0, at = new Date().toISOString() } = {}) {
  return {
    version: SETTINGS_VERSION,
    project_settings_version: projectVersion,
    preset: presetId ?? null,
    captured_at: at,
    settings: normaliseSettings(settings, { presetId: presetId ?? PRESETS[0].id }),
  };
}