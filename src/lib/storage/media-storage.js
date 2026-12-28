// Media storage abstraction. The editor only ever sees a short-lived signed URL;
// it never holds a credential, a bucket URL or a local filesystem path.
//
// Adapters implement: upload(file) -> { uri }, sign(uri) -> { url }.
// - base44Private: development/baseline path (Base44 private files).
// - s3: production adapter, enabled once S3_* secrets exist server-side. It calls
//   the app's own server function so no credential reaches the browser.

import { base44 } from "@/api/base44Client";

export const STORAGE_INTERFACE_VERSION = 1;

export const base44PrivateStorage = {
  id: "base44-private",
  production: false,
  async upload(file) {
    const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
    return { uri: file_uri };
  },
  async sign(uri, expiresIn = 900) {
    if (!uri) return { url: null };
    const { signed_url } = await base44.integrations.Core.CreateFileSignedUrl({ file_uri: uri, expires_in: expiresIn });
    return { url: signed_url };
  },
};

export const s3Storage = {
  id: "s3",
  production: true,
  async upload(file) {
    throw new Error(
      "S3 media storage is not configured. Add the bucket secrets server-side before switching adapters.",
    );
  },
  async sign() {
    throw new Error(
      "S3 media storage is not configured. Add the bucket secrets server-side before switching adapters.",
    );
  },
};

// Swap this single line to move media to the production bucket once its secrets exist.
export function getMediaStorage() {
  return base44PrivateStorage;
}

export async function resolveMediaUrl(uri, cache) {
  if (!uri) return null;
  if (cache?.has(uri)) {
    const entry = cache.get(uri);
    if (entry.expiresAt > Date.now()) return entry.url;
  }
  const { url } = await getMediaStorage().sign(uri);
  if (url && cache) cache.set(uri, { url, expiresAt: Date.now() + 12 * 60 * 1000 });
  return url;
}