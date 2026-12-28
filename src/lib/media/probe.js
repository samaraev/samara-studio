// Browser-side media preparation. Runs before upload so the editor has duration,
// dimensions, a waveform and a thumbnail without decoding the source again.

export function detectCapabilities() {
  if (typeof window === "undefined") {
    return { webcodecs: false, webgpu: false, opfs: false, workers: false, webAudio: false };
  }
  return {
    webcodecs: typeof window.VideoDecoder !== "undefined",
    webgpu: !!navigator.gpu,
    opfs: !!navigator.storage?.getDirectory,
    workers: typeof Worker !== "undefined",
    webAudio: !!(window.AudioContext || window.webkitAudioContext),
  };
}

function peaksFromBuffer(audioBuffer, buckets = 400) {
  const channel = audioBuffer.getChannelData(0);
  const block = Math.max(1, Math.floor(channel.length / buckets));
  const peaks = [];
  for (let i = 0; i < buckets; i += 1) {
    let max = 0;
    const start = i * block;
    for (let j = 0; j < block; j += 32) {
      const value = Math.abs(channel[start + j] || 0);
      if (value > max) max = value;
    }
    peaks.push(Number(max.toFixed(3)));
  }
  return peaks;
}

export async function probeMedia(file, onStage) {
  const objectUrl = URL.createObjectURL(file);
  const isAudio = file.type.startsWith("audio");
  const result = {
    kind: isAudio ? "audio" : "video",
    duration: 0,
    width: undefined,
    height: undefined,
    waveform: [],
  };

  try {
    const element = document.createElement(isAudio ? "audio" : "video");
    element.preload = "metadata";
    element.muted = true;
    element.src = objectUrl;
    await new Promise((resolve, reject) => {
      element.onloadedmetadata = () => resolve();
      element.onerror = () => reject(new Error("metadata"));
      setTimeout(() => reject(new Error("timeout")), 12000);
    });
    result.duration = Number.isFinite(element.duration) ? element.duration : 0;
    if (!isAudio) {
      result.width = element.videoWidth || undefined;
      result.height = element.videoHeight || undefined;
    }
    element.src = "";
  } catch {
    onStage?.("metadata-unavailable");
  }

  if (file.size < 120 * 1024 * 1024) {
    onStage?.("waveform");
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        const buffer = await file.arrayBuffer();
        const ctx = new AudioCtx();
        const decoded = await ctx.decodeAudioData(buffer);
        result.waveform = peaksFromBuffer(decoded);
        if (!result.duration) result.duration = decoded.duration;
        await ctx.close();
      }
    } catch {
      onStage?.("waveform-unavailable");
    }
  }

  URL.revokeObjectURL(objectUrl);
  return result;
}