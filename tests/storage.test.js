// Storage plane tests: safe object keys, limit enforcement, and the shape of a presigned URL.
// Run with: node --test tests/storage.test.js

import test from "node:test";
import assert from "node:assert/strict";
import { buildObjectKey, formatBytes, mergeLimits, validateUpload, DEFAULT_LIMITS } from "../src/lib/storage/limits.js";
import { canonicalPath, canonicalQuery, presignUrl, encodeRfc3986 } from "../src/lib/storage/sigv4.js";

test("object keys are generated from safe segments, never from raw input", () => {
  const key = buildObjectKey({ projectId: "proj-123", name: "../../etc/passwd.mp4", random: "abc123" });
  assert.equal(key, "projects/proj-123/abc123-etc-passwd");
  assert.ok(!key.includes(".."));

  const unicode = buildObjectKey({ projectId: "p/1", name: "Съёмка дня.MOV", random: "r1" });
  assert.equal(unicode, "projects/p1/r1-file");
  assert.ok(!unicode.includes(" "));
});

test("limits reject oversized files, unknown formats and over-full projects", () => {
  const limits = mergeLimits({ max_file_bytes: 1000, max_files_per_project: 2, max_project_bytes: 1500 });

  assert.equal(validateUpload({ mime: "video/mp4", size: 500, name: "a.mp4" }, limits).ok, true);
  assert.equal(
    validateUpload({ mime: "video/mp4", size: 2000, name: "a.mp4" }, limits).error,
    "file_too_large",
  );
  assert.equal(
    validateUpload({ mime: "application/zip", size: 10, name: "a.zip" }, limits).error,
    "format_not_allowed",
  );
  assert.equal(
    validateUpload({ mime: "video/mp4", size: 10, name: "a.mp4" }, limits, { files: 2, bytes: 10 }).error,
    "too_many_files",
  );
  assert.equal(
    validateUpload({ mime: "video/mp4", size: 900, name: "a.mp4" }, limits, { files: 0, bytes: 900 }).error,
    "project_too_large",
  );
});

test("stored settings override defaults only with sane values", () => {
  const merged = mergeLimits({ max_file_bytes: "not a number", part_size_bytes: 0, signed_url_seconds: 900 });
  assert.equal(merged.max_file_bytes, DEFAULT_LIMITS.max_file_bytes);
  assert.equal(merged.part_size_bytes, DEFAULT_LIMITS.part_size_bytes);
  assert.equal(merged.signed_url_seconds, 900);
});

test("byte formatting is stable", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(1024), "1 KB");
  assert.equal(formatBytes(90 * 1024 * 1024), "90 MB");
  assert.equal(formatBytes(20 * 1024 * 1024 * 1024), "20 GB");
});

test("canonical encoding escapes every segment and keeps slashes as separators", () => {
  assert.equal(encodeRfc3986("a b/c"), "a%20b%2Fc");
  const config = { endpoint: "https://acct.r2.cloudflarestorage.com", bucket: "samara-media", forcePathStyle: true };
  assert.equal(canonicalPath(config, "projects/p1/file name.mp4"), "/samara-media/projects/p1/file%20name.mp4");
  assert.equal(canonicalQuery({ uploadId: "u/1", partNumber: 2 }), "partNumber=2&uploadId=u%2F1");
  assert.equal(canonicalQuery({ uploads: "" }), "uploads=");
});

test("presigned URLs carry a valid AWS4 signature and are deterministic", async () => {
  const config = {
    endpoint: "https://acct.r2.cloudflarestorage.com",
    bucket: "samara-media",
    region: "auto",
    accessKeyId: "AKIDEXAMPLE",
    secretAccessKey: "secret",
    forcePathStyle: true,
  };
  const now = new Date("2026-12-28T19:00:00.000Z");
  const first = await presignUrl({ config, method: "PUT", key: "projects/p1/a.mp4", expiresIn: 900, now });
  const second = await presignUrl({ config, method: "PUT", key: "projects/p1/a.mp4", expiresIn: 900, now });

  assert.equal(first.url, second.url);
  const url = new URL(first.url);
  assert.equal(url.searchParams.get("X-Amz-Algorithm"), "AWS4-HMAC-SHA256");
  assert.equal(url.searchParams.get("X-Amz-Expires"), "900");
  assert.equal(url.searchParams.get("X-Amz-SignedHeaders"), "host");
  assert.equal(url.searchParams.get("X-Amz-Credential"), "AKIDEXAMPLE/20261228/auto/s3/aws4_request");
  assert.match(url.searchParams.get("X-Amz-Signature"), /^[0-9a-f]{64}$/);
  assert.equal(url.pathname, "/samara-media/projects/p1/a.mp4");
  assert.ok(first.expiresAt.startsWith("2026-12-28T19:15"));
});

test("multipart part URLs differ per part number", async () => {
  const config = {
    endpoint: "https://acct.r2.cloudflarestorage.com",
    bucket: "b",
    region: "auto",
    accessKeyId: "AK",
    secretAccessKey: "SK",
    forcePathStyle: true,
  };
  const now = new Date("2026-12-28T19:00:00.000Z");
  const one = await presignUrl({ config, method: "PUT", key: "k", query: { partNumber: 1, uploadId: "u" }, now });
  const two = await presignUrl({ config, method: "PUT", key: "k", query: { partNumber: 2, uploadId: "u" }, now });
  assert.notEqual(one.url, two.url);
  assert.equal(new URL(one.url).searchParams.get("partNumber"), "1");
});