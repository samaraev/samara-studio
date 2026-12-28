// Filmstrip frames for video clips. Extracted once per media asset from the signed
// preview URL, cached in memory, and released when the editor unmounts.

const cache = new Map();

export function releaseFilmstrips() {
  cache.clear();
}

export function getCachedFilmstrip(key) {
  return cache.get(key)?.frames ?? null;
}

export function loadFilmstrip(key, url, { count = 8, height = 96 } = {}) {
  if (!url) return Promise.resolve([]);
  const existing = cache.get(key);
  if (existing) return existing.promise;

  const entry = { frames: null };
  entry.promise = new Promise((resolve) => {
    const video = document.createElement("video");
    video.crossOrigin = "anonymous";
    video.muted = true;
    video.preload = "metadata";
    video.src = url;
    const frames = [];

    const finish = () => {
      entry.frames = frames;
      resolve(frames);
    };

    video.onloadedmetadata = async () => {
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      if (!duration) return finish();
      const width = Math.max(64, Math.round((video.videoWidth || 16) / (video.videoHeight || 9) * height));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      for (let i = 0; i < count; i += 1) {
        const time = (duration * (i + 0.5)) / count;
        await new Promise((done) => {
          const onSeeked = () => {
            video.removeEventListener("seeked", onSeeked);
            try {
              ctx.drawImage(video, 0, 0, width, height);
              frames.push(canvas.toDataURL("image/jpeg", 0.55));
            } catch {
              frames.push(null);
            }
            done();
          };
          video.addEventListener("seeked", onSeeked);
          video.currentTime = time;
          setTimeout(done, 1200);
        });
      }
      video.src = "";
      finish();
    };
    video.onerror = finish;
    setTimeout(finish, 15000);
  });

  cache.set(key, entry);
  return entry.promise;
}