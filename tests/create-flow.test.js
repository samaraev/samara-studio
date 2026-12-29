// The upload-to-edit flow: defaults, validation, the capability map and the frozen snapshot.
//
// These are the guarantees the customer experience rests on: a stored setting is always valid, a
// preference the engine cannot apply is never sent as a promise, and a running job keeps the
// configuration it started with.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  APPLIED,
  CAPABILITIES,
  GUIDED,
  PLANNED,
  SETTINGS_VERSION,
  capabilityOf,
  defaultSettings,
  engineSettings,
  leafPaths,
  normaliseSettings,
  settingsBrief,
  settingsSnapshot,
  summariseSettings,
} from "../src/lib/edit/settings.js";
import { editSettingsSchema } from "../src/lib/edit/settings-schema.js";
import { createFlowEn, createFlowRu } from "../src/lib/i18n/create-flow.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("a fresh video starts from a complete, valid settings object", () => {
  const settings = defaultSettings("social");
  assert.equal(settings.version, SETTINGS_VERSION);
  for (const group of ["captions", "video", "audio", "visual"]) {
    assert.equal(typeof settings[group], "object", `${group} exists`);
  }
  assert.equal(settings.video.aspect, "9:16", "the social preset is vertical");
  assert.equal(editSettingsSchema.safeParse(settings).success, true, "defaults satisfy the server schema");
});

test("options the engine does not implement are stored neutral, not as wishes", () => {
  const settings = defaultSettings("marketing");
  assert.equal(settings.audio.music, "none", "no music promise");
  assert.equal(settings.visual.callouts, false);
  assert.equal(settings.visual.mediaCards, false);
  assert.equal(settings.video.zoom, "none");
  assert.equal(settings.captions.emoji, false);
  assert.equal(settings.video.resolution, "1080p", "4K is never the stored default");
});

test("4K is refused and downgraded to what the pipeline renders", () => {
  const settings = normaliseSettings({ video: { resolution: "4k" } });
  assert.equal(settings.video.resolution, "1080p");
  assert.equal(capabilityOf("video.resolution", "4k"), PLANNED);
  assert.equal(capabilityOf("video.resolution", "1080p"), APPLIED);
});

test("every setting is clamped or replaced instead of trusted", () => {
  const settings = normaliseSettings({
    captions: { size: 999, style: "not-a-style", color: "red" },
    video: { cutting: "chaotic", pacing: "energetic" },
    audio: { musicVolume: -20 },
  });
  assert.equal(settings.captions.size, 100, "a planned size is stored neutral");
  assert.equal(settings.captions.style, "clean", "an unknown style falls back");
  assert.equal(settings.captions.color, "#ffffff", "an invalid colour falls back");
  assert.equal(settings.video.cutting, "fast", "an unknown cutting mode falls back to the preset");
  assert.equal(settings.video.pacing, "energetic", "a valid value is kept");
  assert.equal(settings.audio.musicVolume, 0, "a planned volume is stored neutral");
});

test("unknown keys never reach storage", () => {
  const settings = normaliseSettings({ secret: "x", video: { nonsense: true, aspect: "1:1" } });
  assert.equal(settings.secret, undefined);
  assert.equal(settings.video.nonsense, undefined);
  assert.equal(settings.video.aspect, "1:1");
});

test("every leaf declares what the pipeline does with it", () => {
  for (const path of leafPaths(defaultSettings("social"))) {
    if (path === "version") continue;
    assert.ok(CAPABILITIES[path], `${path} is declared in the capability map`);
    assert.ok([APPLIED, GUIDED, PLANNED].includes(capabilityOf(path)), `${path} has a capability`);
  }
});

test("what is sent to the engine is only what it honours", () => {
  const sent = engineSettings({
    captions: { enabled: true, emoji: true, style: "cinematic" },
    video: { hook: true, zoom: "punch", aspect: "9:16", resolution: "4k" },
    audio: { music: "upbeat", sfx: true },
    visual: { callouts: true },
  });
  assert.equal(sent.captions.enabled, true);
  assert.equal(sent.video.hook, true);
  assert.equal(sent.video.aspect, "9:16");
  assert.equal(sent.video.resolution, "1080p");
  assert.equal(sent.captions.emoji, undefined, "planned captions emoji is not sent");
  assert.equal(sent.captions.style, undefined, "planned caption styling is not sent");
  assert.equal(sent.video.zoom, undefined);
  assert.equal(sent.audio, undefined, "the whole audio group is planned");
  assert.equal(sent.visual, undefined);
});

test("the brief never promises a planned option", () => {
  const brief = settingsBrief("social", {
    captions: { enabled: true },
    video: { hook: true, removeSilences: true, aspect: "9:16", resolution: "4k" },
    audio: { music: "upbeat" },
    visual: { callouts: true, transitions: "whip" },
  });
  assert.match(brief, /Aspect: 9:16 at 1080p/);
  assert.match(brief, /Captions: on/);
  assert.match(brief, /strong hook/);
  assert.match(brief, /Remove silences/);
  for (const word of ["music", "emoji", "callout", "4k", "transition", "zoom"]) {
    assert.equal(brief.toLowerCase().includes(word), false, `the brief does not mention ${word}`);
  }
});

test("the summary shows only what will really happen", () => {
  const rows = summariseSettings("social", defaultSettings("social"));
  const ids = rows.map((row) => row.id);
  assert.deepEqual(ids, ["style", "format", "resolution", "captions", "cutting", "pacing", "hook", "silence"]);
  for (const row of rows) {
    assert.ok(row.valueKey || row.value, `${row.id} has something to show`);
  }
});

test("the snapshot is frozen when processing starts", () => {
  const live = defaultSettings("social");
  const snapshot = settingsSnapshot(live, { presetId: "social", projectVersion: 4, at: "2026-01-01T00:00:00.000Z" });
  assert.equal(snapshot.version, SETTINGS_VERSION);
  assert.equal(snapshot.project_settings_version, 4);
  assert.equal(snapshot.preset, "social");
  assert.equal(snapshot.captured_at, "2026-01-01T00:00:00.000Z");

  live.video.hook = false;
  assert.equal(snapshot.settings.video.hook, true, "a later change never reaches the snapshot");
});

test("the server schema rejects a tampered request", () => {
  const valid = defaultSettings("social");
  assert.equal(editSettingsSchema.safeParse(valid).success, true);
  assert.equal(
    editSettingsSchema.safeParse({ ...valid, video: { ...valid.video, cutting: "chaotic" } }).success,
    false,
  );
  assert.equal(
    editSettingsSchema.safeParse({ ...valid, captions: { ...valid.captions, size: 400 } }).success,
    false,
  );
  assert.equal(editSettingsSchema.safeParse({ captions: {} }).success, false, "a partial object is refused");
});

test("the job freezes settings and the project refuses changes mid-run", () => {
  const server = read("src/lib/server-fns.js");
  const queue = server.slice(server.indexOf("export const queueRenderJob"), server.indexOf("// A diagnostic job"));
  assert.match(queue, /settingsSnapshot\(project\.edit_settings/, "the job snapshots the project settings");
  assert.match(queue, /settings_snapshot: snapshot/, "the snapshot is stored on the job");

  const saveFn = server.slice(server.indexOf("export const saveEditSettings"), server.indexOf("export const getEditQuote"));
  assert.match(saveFn, /ACTIVE_STATUSES\.includes\(job\.status\)/, "a running job blocks a settings change");
  assert.match(saveFn, /settings: editSettingsSchema/, "the settings are validated on the server");
  assert.match(saveFn, /settings_version: settingsVersion/, "every save increments the project version");
});

test("the schema stores the version and the snapshot fields", () => {
  const project = read("base44/entities/Project.jsonc");
  assert.match(project, /"settings_version"/);
  assert.match(project, /"settings_updated_at"/);
  const job = read("base44/entities/RenderJob.jsonc");
  assert.match(job, /"settings_snapshot"/);
  assert.match(job, /"settings_version"/);
});

test("preferences appear in the flow, not on a separate tab", () => {
  const route = read("src/routes/_authed/create.jsx");
  assert.match(route, /validateSearch/, "the project id travels in the URL");
  const flow = read("src/components/create/CreateFlow.jsx");
  assert.match(flow, /ensureProject/, "the project is created on the first file");
  assert.match(flow, /assets > 0[\s\S]*PreferencePanel/, "the panel appears once a source is ready");
  assert.match(flow, /getEditQuote/, "the cost is shown before starting");

  const shell = read("src/components/shell/AppShell.jsx");
  assert.equal(shell.includes('to: "/preferences"'), false, "no separate preferences tab in the navigation");
});

test("the uploader can create the project and report each source", () => {
  const uploader = read("src/components/project/MediaUploader.jsx");
  assert.match(uploader, /ensureProject/);
  assert.match(uploader, /onAsset\?\.\(asset\)/);
  assert.match(uploader, /projectId: targetProjectId/);
});

test("every visible string of the new flow exists in both languages", () => {
  const en = Object.keys(createFlowEn);
  const ru = Object.keys(createFlowRu);
  assert.deepEqual(en.sort(), ru.sort(), "English and Russian carry the same keys");

  const dictionary = read("src/lib/i18n/dictionary.js");
  const known = new Set([...en, ...ru]);
  for (const match of dictionary.matchAll(/"([a-zA-Z][\w.-]+)":/g)) known.add(match[1]);

  const files = [
    "src/components/create/CreateFlow.jsx",
    "src/components/create/PreferencePanel.jsx",
    "src/components/create/ProcessingPanel.jsx",
    "src/components/create/CreditSummary.jsx",
    "src/components/create/SettingsSummary.jsx",
    "src/components/create/CaptionLook.jsx",
    "src/components/create/PlannedGroups.jsx",
    "src/components/create/FlowSteps.jsx",
  ];
  for (const file of files) {
    const source = read(file);
    for (const match of source.matchAll(/(?<![\w$])t\("([^"]+)"/g)) {
      assert.ok(known.has(match[1]), `${file} uses a known key: ${match[1]}`);
    }
  }

  for (const value of ["smart", "fast", "balanced", "storytelling", "slow", "normal", "energetic", "on", "off"]) {
    assert.ok(known.has(`flow.value.${value}`), `flow.value.${value} is translated`);
  }
});