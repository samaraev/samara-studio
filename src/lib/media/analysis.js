// Browser-side analysis that runs before an upload finishes: silence ranges from the
// waveform we already decode, and scene cuts from sampled frames. Both are stored on the
// asset so the editor and the AI planner can use real timings instead of guesses.
//
// Everything here degrades quietly: a codec the browser cannot seek, a huge file or a
// missing canvas just returns an empty result, and the upload still completes.

import { probeMedia } from "./probe";

const SILENCE_THRESHOLD = 0.03;
const SILENCE_MIN_SECONDS = 0.4;
const SCENE_THRESHOLD = 0.16;
const SCENE_MIN_GAP_SECONDS = 1.2;
const MAX_SCENE_SAMPLES = 100;
const MAX_SCENE_DURATION = 3600;
const MAX_SCENE_BYTES = 400 * 1024 * 1024;

export function detectSilences(waveform, durationSeconds, options = {}) {
  const threshold = options.threshold ?? SILENCE_THRESHOLD;
  const minSeconds = options.minSeconds ?? SILENCE_MIN_SECONDS;
  if (!Array.isArray(waveform) || waveform.length < 8 || !durationSeconds) return [];

  const perBucket = durationSeconds / waveform.length;
  const ranges = [];
  let openAt = null;

  const close = (endIndex) => {
    const seconds = (endIndex - openAt) * perBucket;
    if (seconds >= minSeconds) {
      ranges.push({
        start: Number((openAt * perBucket).toFixed(2)),
        end: Number((endIndex * perBucket).toFixed(2)),
      });
    }
    openAt = null;
  };

  waveform.forEach((peak, index) => {
    const quiet = Math.abs(Number(peak) || 0) <= threshold;
    if (quiet && openAt === null) openAt = index;
    if (!quiet && openAt !== null) close(index);
  });
  if (openAt !== null) close(waveform.length);

  return ranges.slice(0, 200);
}

function grabLuma(video, time, canvas, context) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      video.removeEventListener("seeked", onSeeked);
      resolve(value);
    };
    const onSeeked = () => {
      try {
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
        const luma = new Float32Array(data.length / 4);
        for (let i = 0; i < luma.length; i += 1) {
          const offset = i * 4;
          luma[i] = (data[offset] * 0.299 + data[offset + 1] * 0.587 + data[offset + 2] * 0.114) / 255;
        }
        finish(luma);
      } catch {
        finish(null);
      }
    };
    video.addEventListener("seeked", onSeeked);
    setTimeout(() => finish(null), 1500);
    try {
      video.currentTime = Math.max(0, Math.min(time, (video.duration || time) - 0.05));
    } catch {
      finish(null);
    }
  });
}

function lumaDiff(a, b) {
  if (!a || !b || a.length !== b.length) return 1;
  let total = 0;
  for (let i = 0; i < a.length; i += 1) total += Math.abs(a[i] - b[i]);
  return total / a.length;
}

export async function detectScenes(file, options = {}) {
  if (!file?.type?.startsWith("video")) return [];
  if (file.size > MAX_SCENE_BYTES) return [];
  if (typeof document === "undefined") return [];

  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.preload = "metadata";
  video.src = url;

  try {
    await new Promise((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error("metadata"));
      setTimeout(() => reject(new Error("timeout")), 12000);
    });

    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    if (duration < 2 || duration > MAX_SCENE_DURATION) return [];

    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 18;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return [];

    const samples = Math.min(MAX_SCENE_SAMPLES, Math.max(8, Math.round(duration / 1.5)));
    const step = duration / samples;
    const cuts = [];
    let previous = null;
    let lastCut = -SCENE_MIN_GAP_SECONDS;

    for (let index = 0; index < samples; index += 1) {
      const time = Math.min(duration - 0.1, index * step + step / 2);
      const luma = await grabLuma(video, time, canvas, context);
      if (!luma) continue;
      if (previous) {
        const diff = lumaDiff(previous, luma);
        if (diff >= (options.threshold ?? SCENE_THRESHOLD) && time - lastCut >= SCENE_MIN_GAP_SECONDS) {
          cuts.push(Number(time.toFixed(2)));
          lastCut = time;
        }
      }
      previous = luma;
    }
    return cuts.slice(0, 200);
  } catch {
    return [];
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

/**
 * The full pre-upload pass. `probeMedia` supplies duration, dimensions and the waveform;
 * silence ranges come from that waveform, scene cuts from sampled frames. Both are hints:
 * they never block an upload and are reported as empty when the browser cannot produce them.
 */
export async function analyseMedia(file, onStage) {
  const probe = await probeMedia(file, onStage);
  const silences = probe.waveform?.length ? detectSilences(probe.waveform, probe.duration) : [];

  onStage?.("scenes");
  const sceneCuts = await detectScenes(file);

  return {
    ...probe,
    silences,
    scene_cuts: sceneCuts,
    analysis_version: 1,
  };
}