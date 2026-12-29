import test from "node:test";
import assert from "node:assert/strict";
import {
  GIB,
  MAX_CLIPS_PER_PROJECT,
  MAX_FILE_BYTES,
  MAX_DURATION_SECONDS,
  MIN_DURATION_SECONDS,
  MIN_SHORT_SIDE,
  checkSource,
  sourcePolicy,
} from "../src/lib/clips/requirements.js";

test("a 1080p vertical clip inside every limit passes", () => {
  const verdict = checkSource({
    mime: "video/mp4",
    sizeBytes: 800 * 1024 * 1024,
    durationSeconds: 480,
    width: 1080,
    height: 1920,
  });
  assert.equal(verdict.ok, true);
});

test("a horizontal 1920x1080 source passes, because the short side is what counts", () => {
  const verdict = checkSource({
    mime: "video/quicktime",
    sizeBytes: 2 * GIB,
    durationSeconds: 1800,
    width: 1920,
    height: 1080,
  });
  assert.equal(verdict.ok, true);
});

test("a file above 10 GB is refused", () => {
  const verdict = checkSource({ mime: "video/mp4", sizeBytes: MAX_FILE_BYTES + 1, durationSeconds: 60 });
  assert.equal(verdict.ok, false);
  assert.equal(verdict.code, "source_too_large");
});

test("exactly 10 GB is still accepted", () => {
  assert.equal(checkSource({ mime: "video/mp4", sizeBytes: MAX_FILE_BYTES, durationSeconds: 60 }).ok, true);
});

test("a clip shorter than 15 seconds is refused", () => {
  const verdict = checkSource({ mime: "video/mp4", sizeBytes: 1024, durationSeconds: MIN_DURATION_SECONDS - 1 });
  assert.equal(verdict.code, "source_too_short");
});

test("a clip longer than 60 minutes is refused", () => {
  const verdict = checkSource({
    mime: "video/mp4",
    sizeBytes: 1024,
    durationSeconds: MAX_DURATION_SECONDS + 1,
  });
  assert.equal(verdict.code, "source_too_long");
});

test("a 60 minute clip is accepted", () => {
  assert.equal(
    checkSource({ mime: "video/mp4", sizeBytes: 1024, durationSeconds: MAX_DURATION_SECONDS }).ok,
    true,
  );
});

test("a source below 720 on its short side is refused", () => {
  const verdict = checkSource({ mime: "video/mp4", sizeBytes: 1024, durationSeconds: 60, width: 1280, height: 719 });
  assert.equal(verdict.code, "source_too_small");
  assert.equal(
    checkSource({ mime: "video/mp4", sizeBytes: 1024, durationSeconds: 60, width: 1280, height: MIN_SHORT_SIDE }).ok,
    true,
  );
});

test("an unsupported container is refused", () => {
  const verdict = checkSource({ mime: "video/x-flv", sizeBytes: 1024, durationSeconds: 60 });
  assert.equal(verdict.code, "unsupported_format");
});

test("the eleventh clip in a project is refused", () => {
  const verdict = checkSource({ mime: "video/mp4", sizeBytes: 1024, durationSeconds: 60, clipsInProject: MAX_CLIPS_PER_PROJECT });
  assert.equal(verdict.code, "too_many_clips");
  assert.equal(
    checkSource({ mime: "video/mp4", sizeBytes: 1024, durationSeconds: 60, clipsInProject: MAX_CLIPS_PER_PROJECT - 1 }).ok,
    true,
  );
});

test("audio is exempt from the video rules", () => {
  const verdict = checkSource({
    mime: "audio/wav",
    kind: "audio",
    sizeBytes: 2 * 1024 * 1024,
    durationSeconds: 5,
    width: 0,
    height: 0,
  });
  assert.equal(verdict.ok, true);
});

test("a missing duration or resolution does not block the upload", () => {
  assert.equal(checkSource({ mime: "video/mp4", sizeBytes: 1024 }).ok, true);
});

test("the published policy matches the constants", () => {
  const policy = sourcePolicy();
  assert.equal(policy.maxFileBytes, MAX_FILE_BYTES);
  assert.equal(policy.maxFileLabel, "10 GB");
  assert.equal(policy.maxDurationMinutes, 60);
  assert.equal(policy.maxClipsPerProject, 10);
  assert.equal(policy.minShortSide, 720);
  assert.equal(policy.maxConcurrentUploads, 2);
});