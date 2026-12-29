// Server-only storage client: configuration from app secrets, plus the object operations the
// app needs. No credential ever leaves this module.
//
// Secrets: S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY,
//          S3_REGION (default "auto"), S3_FORCE_PATH_STYLE (default true).

import { secrets } from "base44:runtime";
import { presignUrl, signedFetch } from "@/lib/storage/sigv4";

export const STORAGE_SCHEME = "s3";

export function readStorageConfig(overrides = {}) {
  const endpoint = String(overrides.endpoint || secrets.get("S3_ENDPOINT") || "").replace(/\/+$/, "");
  const bucket = String(overrides.bucket || secrets.get("S3_BUCKET") || "");
  const accessKeyId = secrets.get("S3_ACCESS_KEY_ID") || "";
  const secretAccessKey = secrets.get("S3_SECRET_ACCESS_KEY") || "";
  const region = String(overrides.region || secrets.get("S3_REGION") || "auto");

  const missing = [];
  if (!endpoint) missing.push("S3_ENDPOINT");
  if (!bucket) missing.push("S3_BUCKET");
  if (!accessKeyId) missing.push("S3_ACCESS_KEY_ID");
  if (!secretAccessKey) missing.push("S3_SECRET_ACCESS_KEY");

  let endpointHost = "";
  try {
    endpointHost = endpoint ? new URL(endpoint).host : "";
  } catch {
    missing.push("S3_ENDPOINT");
  }

  const provider =
    overrides.provider ||
    (/r2\.cloudflarestorage\.com/.test(endpoint)
      ? "cloudflare_r2"
      : endpoint
        ? "s3_compatible"
        : "");

  return {
    endpoint,
    endpointHost,
    bucket,
    region,
    accessKeyId,
    secretAccessKey,
    provider,
    forcePathStyle: secrets.get("S3_FORCE_PATH_STYLE") !== "false",
    configured: missing.length === 0,
    missing,
  };
}

export function requireConfig(overrides) {
  const config = readStorageConfig(overrides);
  if (!config.configured) {
    const error = new Error(
      `Object storage is not configured. Add the ${config.missing.join(", ")} secret${
        config.missing.length > 1 ? "s" : ""
      } to the app. Large files cannot be uploaded until then.`,
    );
    error.code = "storage_not_configured";
    error.missing = config.missing;
    throw error;
  }
  return config;
}

export async function createMultipartUpload(config, key, contentType) {
  const response = await signedFetch({
    config,
    method: "POST",
    key,
    query: { uploads: "" },
    headers: { "content-type": contentType || "application/octet-stream" },
  });
  if (!response.ok) throw new Error(`multipart_create_failed: HTTP ${response.status}`);
  const xml = await response.text();
  const uploadId = (xml.match(/<UploadId>([^<]+)<\/UploadId>/) || [])[1];
  if (!uploadId) throw new Error("multipart_create_failed: no upload id in response");
  return uploadId;
}

export async function completeMultipartUpload(config, key, uploadId, parts) {
  const body = `<CompleteMultipartUpload>${parts
    .slice()
    .sort((a, b) => a.partNumber - b.partNumber)
    .map((part) => `<Part><PartNumber>${part.partNumber}</PartNumber><ETag>${part.etag}</ETag></Part>`)
    .join("")}</CompleteMultipartUpload>`;
  const response = await signedFetch({
    config,
    method: "POST",
    key,
    query: { uploadId },
    headers: { "content-type": "application/xml" },
    body,
  });
  if (!response.ok) throw new Error(`multipart_complete_failed: HTTP ${response.status}`);
  return true;
}

export async function abortMultipartUpload(config, key, uploadId) {
  const response = await signedFetch({ config, method: "DELETE", key, query: { uploadId } });
  return response.ok;
}

export async function headObject(config, key) {
  const response = await signedFetch({ config, method: "HEAD", key });
  if (!response.ok) return { exists: false, size: 0, contentType: "" };
  return {
    exists: true,
    size: Number(response.headers.get("content-length") || 0),
    contentType: response.headers.get("content-type") || "",
    etag: (response.headers.get("etag") || "").replace(/"/g, ""),
    // Base64 SHA-256, present only when the bucket stores and returns one. Absent means the digest
    // cannot be compared, never that it matched.
    checksumSha256: response.headers.get("x-amz-checksum-sha256") || "",
  };
}

export async function deleteObject(config, key) {
  const response = await signedFetch({ config, method: "DELETE", key });
  return response.ok;
}

export async function testConnection(config) {
  const response = await signedFetch({ config, method: "HEAD", key: "" });
  return {
    ok: response.ok,
    status: response.status,
    message: response.ok
      ? "Bucket reached with the configured credentials."
      : response.status === 403
        ? "Credentials were rejected (403). Check the access key and its bucket permissions."
        : response.status === 404
          ? "Bucket not found (404). Check the bucket name and endpoint."
          : `Storage answered HTTP ${response.status}.`,
  };
}

export async function signDownload(config, key, expiresIn) {
  return presignUrl({ config, method: "GET", key, expiresIn });
}

export async function signUpload(config, key, expiresIn) {
  return presignUrl({ config, method: "PUT", key, expiresIn });
}

export async function signPart(config, key, uploadId, partNumber, expiresIn) {
  return presignUrl({ config, method: "PUT", key, expiresIn, query: { partNumber, uploadId } });
}

export function storageUri(key) {
  return `${STORAGE_SCHEME}://${key}`;
}

export function keyFromUri(uri) {
  const value = String(uri || "");
  return value.startsWith(`${STORAGE_SCHEME}://`) ? value.slice(STORAGE_SCHEME.length + 3) : null;
}