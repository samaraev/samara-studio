// Editing presets and the settings shape they populate. One source of truth for the wizard,
// the advanced editor and the worker payload.

export const PRESETS = [
  {
    id: "social",
    labelKey: "preset.social",
    bodyKey: "preset.social.body",
    aspect: "9:16",
    content_type: "social",
    settings: {
      captions: { enabled: true, style: "bold-pop", color: "#ffffff", size: 100, position: "bottom", dynamic: true, highlight: true, emoji: false },
      video: { cutting: "fast", pacing: "energetic", hook: true, zoom: "subtle", motion: "auto", aspect: "9:16", resolution: "1080p" },
      audio: { cleanup: true, enhance: true, music: "upbeat", sfx: true, musicVolume: 35, voiceVolume: 100 },
      visual: { transitions: "smooth", mediaCards: true, images: true, callouts: true, titles: true, brandColor: "#d69d5c" },
    },
  },
  {
    id: "professional",
    labelKey: "preset.professional",
    bodyKey: "preset.professional.body",
    aspect: "16:9",
    content_type: "interview",
    settings: {
      captions: { enabled: true, style: "clean", color: "#ffffff", size: 90, position: "bottom", dynamic: false, highlight: false, emoji: false },
      video: { cutting: "balanced", pacing: "normal", hook: false, zoom: "none", motion: "subtle", aspect: "16:9", resolution: "1080p" },
      audio: { cleanup: true, enhance: true, music: "ambient", sfx: false, musicVolume: 18, voiceVolume: 100 },
      visual: { transitions: "cut", mediaCards: false, images: false, callouts: true, titles: true, brandColor: "#d69d5c" },
    },
  },
  {
    id: "cinematic",
    labelKey: "preset.cinematic",
    bodyKey: "preset.cinematic.body",
    aspect: "16:9",
    content_type: "event",
    settings: {
      captions: { enabled: false, style: "cinematic", color: "#f5efe6", size: 85, position: "bottom", dynamic: false, highlight: false, emoji: false },
      video: { cutting: "storytelling", pacing: "slow", hook: true, zoom: "slow", motion: "cinematic", aspect: "16:9", resolution: "4k" },
      audio: { cleanup: true, enhance: false, music: "cinematic", sfx: false, musicVolume: 45, voiceVolume: 90 },
      visual: { transitions: "crossfade", mediaCards: false, images: false, callouts: false, titles: true, brandColor: "#c9a227" },
    },
  },
  {
    id: "marketing",
    labelKey: "preset.marketing",
    bodyKey: "preset.marketing.body",
    aspect: "9:16",
    content_type: "social",
    settings: {
      captions: { enabled: true, style: "highlight", color: "#ffffff", size: 105, position: "center", dynamic: true, highlight: true, emoji: true },
      video: { cutting: "fast", pacing: "energetic", hook: true, zoom: "punch", motion: "auto", aspect: "9:16", resolution: "1080p" },
      audio: { cleanup: true, enhance: true, music: "upbeat", sfx: true, musicVolume: 45, voiceVolume: 95 },
      visual: { transitions: "whip", mediaCards: true, images: true, callouts: true, titles: true, brandColor: "#d69d5c" },
    },
  },
  {
    id: "podcast",
    labelKey: "preset.podcast",
    bodyKey: "preset.podcast.body",
    aspect: "9:16",
    content_type: "interview",
    settings: {
      captions: { enabled: true, style: "bold-pop", color: "#ffffff", size: 100, position: "center", dynamic: true, highlight: true, emoji: false },
      video: { cutting: "smart", pacing: "normal", hook: true, zoom: "none", motion: "none", aspect: "9:16", resolution: "1080p" },
      audio: { cleanup: true, enhance: true, music: "minimal", sfx: false, musicVolume: 12, voiceVolume: 100 },
      visual: { transitions: "cut", mediaCards: true, images: false, callouts: true, titles: true, brandColor: "#8ab4a0" },
    },
  },
];

export const DEFAULT_SETTINGS = PRESETS[0].settings;

export function presetById(id) {
  return PRESETS.find((preset) => preset.id === id) ?? PRESETS[0];
}

export function settingsForPreset(id) {
  return JSON.parse(JSON.stringify(presetById(id).settings));
}

// A one-line human brief the local model receives alongside the structured settings.
export function describeSettings(preset, settings) {
  const lines = [
    `Preset: ${preset.id}`,
    `Aspect: ${settings.video.aspect} at ${settings.video.resolution}`,
    `Cutting: ${settings.video.cutting}, pacing ${settings.video.pacing}`,
    `Captions: ${settings.captions.enabled ? `${settings.captions.style}, ${settings.captions.position}${settings.captions.dynamic ? ", word by word" : ""}${settings.captions.highlight ? ", highlight keywords" : ""}` : "off"}`,
    `Audio: cleanup ${settings.audio.cleanup ? "on" : "off"}, voice enhance ${settings.audio.enhance ? "on" : "off"}, music ${settings.audio.music} at ${settings.audio.musicVolume}%`,
    `Visuals: transitions ${settings.visual.transitions}, titles ${settings.visual.titles ? "on" : "off"}, callouts ${settings.visual.callouts ? "on" : "off"}, brand ${settings.visual.brandColor}`,
  ];
  if (settings.video.hook) lines.push("Open with a strong hook in the first two seconds.");
  return lines.join("\n");
}