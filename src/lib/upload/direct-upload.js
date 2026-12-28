// Browser-side direct upload to private object storage.
//
// The browser never holds a storage credential: the app issues a short-lived URL per part,
// the bytes go straight to the bucket, and the app records the finished object. A session
// survives a broken connection, so a retry continues instead of starting from zero.

import { createMediaUpload, signUploadPart, completeMediaUpload } from "@/lib/storage-fns";

const RESUME_PREFIX = "samara:upload:";
const RESUME_TTL = 60 * 60 * 1000;

function resumeKey(projectId, file) {
  return `${RESUME_PREFIX}${projectId}:${file.name}:${file.size}:${file.lastModified}`;
}

function readResume(key) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const value = JSON.parse(raw);
    if (!value?.sessionId || Date.now() - value.savedAt > RESUME_TTL) return null;
    return value;
  } catch {
    return null;
  }
}

function writeResume(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify({ ...value, savedAt: Date.now() }));
  } catch {
    /* storage full or blocked: resume is a convenience, not a requirement */
  }
}

function clearResume(key) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

function putPart(url, blob, onProgress) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url, true);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded);
    };
    request.onload = () => {
      if (request.status < 200 || request.status >= 300) {
        reject(new Error(`Storage rejected the upload (HTTP ${request.status}).`));
        return;
      }
      const etag = request.getResponseHeader("etag");
      if (!etag) {
        reject(new Error("The bucket returned no ETag. Add ExposeHeaders: ETag to the bucket's CORS rule."));
        return;
      }
      resolve(etag.replace(/"/g, ""));
    };
    request.onerror = () => reject(new Error("network"));
    request.onabort = () => reject(new Error("The upload was cancelled."));
    request.send(blob);
  });
}

async function withRetry(run, attempts = 3) {
  let last;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await run(attempt);
    } catch (error) {
      last = error;
      if (error?.message === "The upload was cancelled.") throw error;
      await new Promise((resolve) => setTimeout(resolve, 800 * attempt));
    }
  }
  throw last;
}

export async function uploadFileDirect({ projectId, file, probe, onProgress, onStage }) {
  const storeKey = resumeKey(projectId, file);
  const previous = readResume(storeKey);

  let session = previous
    ? {
        sessionId: previous.sessionId,
        key: previous.key,
        mode: previous.mode,
        partSize: previous.partSize,
        partsTotal: previous.partsTotal,
        parts: [],
      }
    : null;

  if (!session) {
    onStage?.("starting");
    session = await createMediaUpload({
      data: { projectId, name: file.name, mime: file.type, size: file.size },
    });
  } else {
    onStage?.("resuming");
  }

  const partSize = session.partSize;
  const total = session.partsTotal;
  const done = new Map((previous?.parts ?? []).map((part) => [part.partNumber, part.etag]));
  const known = new Map((session.parts ?? []).map((part) => [part.partNumber, part.url]));

  let uploaded = 0;
  for (let partNumber = 1; partNumber <= total; partNumber += 1) {
    const start = (partNumber - 1) * partSize;
    const end = Math.min(file.size, start + partSize);
    const blob = file.slice(start, end);

    if (done.has(partNumber)) {
      uploaded += blob.size;
      onProgress?.(uploaded, file.size);
      continue;
    }

    onStage?.("uploading");
    let base = uploaded;
    const url =
      known.get(partNumber) ??
      (await signUploadPart({ data: { sessionId: session.sessionId, partNumber } })).url;

    const etag = await withRetry(async (attempt) => {
      const target =
        attempt === 1
          ? url
          : (await signUploadPart({ data: { sessionId: session.sessionId, partNumber } })).url;
      return putPart(target, blob, (loaded) => onProgress?.(base + loaded, file.size));
    });

    done.set(partNumber, etag);
    uploaded = base + blob.size;
    onProgress?.(uploaded, file.size);
    writeResume(storeKey, {
      sessionId: session.sessionId,
      key: session.key,
      mode: session.mode,
      partSize,
      partsTotal: total,
      parts: [...done.entries()].map(([number, value]) => ({ partNumber: number, etag: value })),
    });
  }

  onStage?.("verifying");
  const result = await completeMediaUpload({
    data: {
      sessionId: session.sessionId,
      parts: session.mode === "single" ? undefined : [...done.entries()].map(([partNumber, etag]) => ({ partNumber, etag })),
      checksum: probe?.checksum,
      durationSeconds: probe?.duration,
      width: probe?.width,
      height: probe?.height,
      fps: 30,
      kind: probe?.kind,
      waveform: probe?.waveform,
      silences: probe?.silences,
      sceneCuts: probe?.scene_cuts,
    },
  });

  clearResume(storeKey);
  return result;
}