// Independent confirmation that a reported output object is really in the bucket.
//
// The engine's own word is not enough: it says "uploaded", storage says whether an object with that
// key exists and how big it is. This probe reads only that, and reports honestly what it could and
// could not establish:
//
//   size     — a HEAD gives it exactly.
//   sha256   — only when the bucket returns `x-amz-checksum-sha256` (base64); otherwise null, and the
//              digest is recorded as uncompared rather than assumed to match.
//   readable — a HEAD proves presence, never decodability. `null` means unknown, which is why the
//              engine must also declare `output_readable`.
//
// Server-only: it reads the storage secrets.

import { headObject, keyFromUri, readStorageConfig } from "@/lib/storage/s3.server";

function hexFromBase64(value) {
  if (typeof value !== "string" || !value) return null;
  try {
    const binary = atob(value);
    let hex = "";
    for (let index = 0; index < binary.length; index += 1) {
      hex += binary.charCodeAt(index).toString(16).padStart(2, "0");
    }
    return hex.length === 64 ? hex : null;
  } catch {
    return null;
  }
}

export async function probeOutputObject({ objectKey }) {
  const raw = String(objectKey ?? "").trim();
  if (!raw) return { checked: false, error: "output_object_key_missing" };

  // A report may name a bare key or a full storage URI; both resolve to the same object.
  const key = keyFromUri(raw) || raw;
  if (!key) return { checked: false, error: "output_object_key_missing" };

  const config = readStorageConfig();
  if (!config.configured) return { checked: false, error: "storage_not_configured" };

  let head;
  try {
    head = await headObject(config, key);
  } catch {
    return { checked: false, error: "storage_error" };
  }

  if (!head.exists) {
    return { checked: true, exists: false, size: null, sha256: null, readable: null };
  }

  return {
    checked: true,
    exists: true,
    size: Number(head.size) || 0,
    sha256: hexFromBase64(head.checksumSha256),
    readable: null,
  };
}