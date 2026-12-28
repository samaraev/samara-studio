// Storage plane implementation. Server-only: every entry point takes the caller's Base44
// client (which already enforces ownership) and the service-role client where admin records
// are needed. The browser never imports this file.

import {
  abortMultipartUpload,
  completeMultipartUpload,
  createMultipartUpload,
  deleteObject,
  headObject,
  keyFromUri,
  readStorageConfig,
  requireConfig,
  signDownload,
  signPart,
  signUpload,
  storageUri,
  testConnection,
} from "@/lib/storage/s3.server";
import { DEFAULT_LIMITS, buildObjectKey, formatBytes, mergeLimits, validateUpload } from "@/lib/storage/limits";

function asItems(page) {
  return Array.isArray(page) ? page : page?.items ?? [];
}

export function publicLimits(limits) {
  return {
    maxFileBytes: limits.max_file_bytes,
    maxProjectBytes: limits.max_project_bytes,
    maxFilesPerProject: limits.max_files_per_project,
    maxOutputBytes: limits.max_output_bytes,
    signedUrlSeconds: limits.signed_url_seconds,
    allowedFormats: limits.allowed_formats,
  };
}

export async function loadLimits(service) {
  const records = asItems(await service.entities.StorageSettings.list({ limit: 1 }));
  return { record: records[0] ?? null, limits: mergeLimits(records[0]) };
}

export function storageOverrides(record) {
  if (!record) return {};
  return {
    provider: record.provider_override || undefined,
    bucket: record.bucket_override || undefined,
    endpoint: record.endpoint_override || undefined,
    region: record.region_override || undefined,
  };
}

async function projectUsage(base44, projectId) {
  const result = await base44.entities.MediaAsset.aggregate({
    query: { project_id: projectId },
    sum: ["size_bytes"],
  });
  const row = result?.rows?.[0] ?? {};
  return { files: Number(row.count ?? 0), bytes: Number(row.sum_size_bytes ?? 0) };
}

export async function assertProject(base44, projectId) {
  const project = await base44.entities.Project.get(projectId).catch((error) => {
    if (error?.status === 404) return null;
    throw error;
  });
  if (!project) {
    const missing = new Error("That project was not found, or it belongs to another account.");
    missing.code = "project_not_found";
    throw missing;
  }
  return project;
}

export async function uploadLimits({ base44, service }) {
  const { limits } = await loadLimits(service);
  const config = readStorageConfig();
  return {
    ...publicLimits(limits),
    storageConfigured: config.configured,
    missingSecrets: config.missing,
    partSize: limits.part_size_bytes,
    defaults: publicLimits(DEFAULT_LIMITS),
  };
}

export async function createUpload({ base44, service, data }) {
  await assertProject(base44, data.projectId);
  const { record, limits } = await loadLimits(service);
  const config = requireConfig(storageOverrides(record));

  const usage = await projectUsage(base44, data.projectId);
  const check = validateUpload({ mime: data.mime, size: data.size, name: data.name }, limits, usage);
  if (!check.ok) {
    const error = new Error(check.message);
    error.code = check.error;
    throw error;
  }

  const key = buildObjectKey({ projectId: data.projectId, name: data.name, random: crypto.randomUUID().slice(0, 13) });
  const partSize = limits.part_size_bytes;
  const mode = data.size > partSize ? "multipart" : "single";
  const expiresIn = Math.min(3600, limits.signed_url_seconds);

  let uploadId = null;
  let parts;
  if (mode === "multipart") {
    uploadId = await createMultipartUpload(config, key, data.mime);
    const total = Math.ceil(data.size / partSize);
    parts = await Promise.all(
      Array.from({ length: Math.min(total, 25) }, async (_, index) => {
        const signed = await signPart(config, key, uploadId, index + 1, expiresIn);
        return { partNumber: index + 1, url: signed.url };
      }),
    );
  } else {
    const signed = await signUpload(config, key, expiresIn);
    parts = [{ partNumber: 1, url: signed.url }];
  }

  const session = await base44.entities.UploadSession.create({
    project_id: data.projectId,
    origin: "customer",
    key,
    upload_id: uploadId,
    mode,
    name: data.name,
    mime_type: data.mime,
    size_bytes: data.size,
    part_size: partSize,
    parts_total: mode === "multipart" ? Math.ceil(data.size / partSize) : 1,
    status: "pending",
    expires_at: new Date(Date.now() + expiresIn * 1000).toISOString(),
    storage_provider: config.provider,
  });

  return {
    sessionId: session.id,
    key,
    mode,
    uploadId,
    partSize,
    partsTotal: session.parts_total,
    parts,
    expiresIn,
    storageProvider: config.provider,
  };
}

export async function signPartUrl({ base44, service, data }) {
  const session = await base44.entities.UploadSession.get(data.sessionId);
  if (session.status !== "pending" || !session.upload_id) {
    throw new Error("This upload session is no longer open. Start the upload again.");
  }
  const { record, limits } = await loadLimits(service);
  const config = requireConfig(storageOverrides(record));
  const signed = await signPart(
    config,
    session.key,
    session.upload_id,
    data.partNumber,
    Math.min(3600, limits.signed_url_seconds),
  );
  return { partNumber: data.partNumber, url: signed.url };
}

export async function finishUpload({ base44, service, data }) {
  const session = await base44.entities.UploadSession.get(data.sessionId);
  if (session.status === "completed" && session.media_id) {
    return { mediaId: session.media_id, alreadyCompleted: true };
  }
  if (session.status !== "pending") throw new Error("This upload session is closed.");

  const { record } = await loadLimits(service);
  const config = requireConfig(storageOverrides(record));
  await assertProject(base44, session.project_id);

  if (session.mode === "multipart") {
    if (!data.parts?.length) throw new Error("The uploaded parts were not reported.");
    await completeMultipartUpload(config, session.key, session.upload_id, data.parts);
  }

  const head = await headObject(config, session.key);
  if (!head.exists) {
    throw new Error("The upload did not reach storage. Try again, or check the bucket's CORS settings.");
  }
  if (head.size !== Number(session.size_bytes)) {
    throw new Error(
      `Storage received ${formatBytes(head.size)} but the file is ${formatBytes(session.size_bytes)}. The upload was incomplete.`,
    );
  }

  const asset = await base44.entities.MediaAsset.create({
    project_id: session.project_id,
    name: session.name,
    kind: data.kind ?? (session.mime_type?.startsWith("audio") ? "audio" : "video"),
    file_uri: storageUri(session.key),
    storage_key: session.key,
    storage_provider: config.provider,
    mime_type: session.mime_type,
    size_bytes: head.size,
    checksum: data.checksum,
    upload_session_id: session.id,
    source: "upload",
    duration_seconds: data.durationSeconds ?? 0,
    width: data.width,
    height: data.height,
    fps: data.fps,
    waveform: data.waveform ?? [],
    silences: data.silences ?? [],
    scene_cuts: data.sceneCuts ?? [],
    analysis_version: (data.silences ?? []).length || (data.sceneCuts ?? []).length ? 1 : 0,
    status: "ready",
  });

  await base44.entities.UploadSession.update(session.id, {
    status: "completed",
    completed_at: new Date().toISOString(),
    media_id: asset.id,
  });

  return { mediaId: asset.id, size: head.size, key: session.key };
}

export async function cancelUpload({ base44, data }) {
  const session = await base44.entities.UploadSession.get(data.sessionId);
  if (session.status !== "pending") return { aborted: false };
  if (session.upload_id) {
    const config = readStorageConfig();
    if (config.configured) await abortMultipartUpload(config, session.key, session.upload_id).catch(() => false);
  }
  await base44.entities.UploadSession.update(session.id, {
    status: "aborted",
    completed_at: new Date().toISOString(),
  });
  return { aborted: true };
}

export async function signStoredUri({ base44, service, uri, expiresIn }) {
  const key = keyFromUri(uri);
  if (key) {
    const config = readStorageConfig();
    if (!config.configured) throw new Error("Object storage is not configured, so this file cannot be opened.");
    const signed = await signDownload(config, key, expiresIn);
    return signed.url;
  }
  const { signed_url } = await base44.integrations.Core.CreateFileSignedUrl({
    file_uri: uri,
    expires_in: Math.min(3600, expiresIn),
  });
  return signed_url;
}

export async function mediaUrl({ base44, service, data }) {
  const asset = await base44.entities.MediaAsset.get(data.mediaId);
  const { record, limits } = await loadLimits(service);
  const url = await signStoredUri({
    base44,
    service,
    uri: asset.file_uri,
    expiresIn: Math.min(3600, limits.signed_url_seconds),
  });
  return { url, name: asset.name, mimeType: asset.mime_type, size: asset.size_bytes };
}

// Signing a bare URI is only allowed when that URI belongs to the caller's own project.
export async function signOwnedUri({ base44, service, data }) {
  const project = await assertProject(base44, data.projectId);
  const { record, limits } = await loadLimits(service);
  const expiresIn = Math.min(3600, limits.signed_url_seconds);
  if (project.preview_uri && project.preview_uri === data.uri) {
    return { url: await signStoredUri({ base44, service, uri: data.uri, expiresIn }) };
  }
  const assets = asItems(
    await base44.entities.MediaAsset.filter({ project_id: project.id }, { limit: 200 }),
  );
  if (!assets.some((asset) => asset.file_uri === data.uri)) {
    throw new Error("That file does not belong to this project.");
  }
  return { url: await signStoredUri({ base44, service, uri: data.uri, expiresIn }) };
}

export async function outputUrl({ base44, service, data }) {
  const project = await assertProject(base44, data.projectId);
  if (!project.preview_uri) return { url: null };
  const { record, limits } = await loadLimits(service);
  const url = await signStoredUri({
    base44,
    service,
    uri: project.preview_uri,
    expiresIn: Math.min(3600, limits.signed_url_seconds),
  });
  return { url, simulated: project.preview_is_simulated === true };
}

export async function storageOverview({ service }) {
  const { record, limits } = await loadLimits(service);
  const config = readStorageConfig(storageOverrides(record));

  const [assets, renders, sessions] = await Promise.all([
    service.entities.MediaAsset.aggregate({ query: {}, sum: ["size_bytes"] }),
    service.entities.RenderJob.aggregate({ query: { kind: "final_render" }, sum: ["result_size_bytes"] }),
    service.entities.UploadSession.list({ sort: "-created_date", limit: 100 }),
  ]);

  const assetRow = assets?.rows?.[0] ?? {};
  const renderRow = renders?.rows?.[0] ?? {};
  const sessionList = asItems(sessions);
  const expired = sessionList.filter(
    (session) => session.status === "pending" && session.expires_at && new Date(session.expires_at) < new Date(),
  );

  return {
    provider: config.provider || "not configured",
    configured: config.configured,
    missingSecrets: config.missing,
    endpoint: config.endpointHost,
    bucket: config.bucket,
    region: config.region,
    settings: {
      max_file_bytes: limits.max_file_bytes,
      max_project_bytes: limits.max_project_bytes,
      max_files_per_project: limits.max_files_per_project,
      max_output_bytes: limits.max_output_bytes,
      max_customer_bytes: limits.max_customer_bytes,
      signed_url_seconds: limits.signed_url_seconds,
      part_size_bytes: limits.part_size_bytes,
      retention_days: limits.retention_days,
      allowed_formats: limits.allowed_formats,
      provider_override: record?.provider_override ?? "",
      bucket_override: record?.bucket_override ?? "",
      endpoint_override: record?.endpoint_override ?? "",
      region_override: record?.region_override ?? "",
    },
    usage: {
      files: Number(assetRow.count ?? 0),
      bytes: Number(assetRow.sum_size_bytes ?? 0),
      renders: Number(renderRow.count ?? 0),
      renderBytes: Number(renderRow.sum_result_size_bytes ?? 0),
    },
    sessions: {
      active: sessionList.filter((session) => session.status === "pending").length,
      failed: sessionList.filter((session) => session.status === "failed").length,
      expired: expired.length,
      recent: sessionList.slice(0, 12),
    },
  };
}

export async function persistSettings({ service, data }) {
  const { record } = await loadLimits(service);
  if (record) return service.entities.StorageSettings.update(record.id, data);
  return service.entities.StorageSettings.create(data);
}

export async function checkConnection({ service }) {
  const { record } = await loadLimits(service);
  const config = readStorageConfig(storageOverrides(record));
  if (!config.configured) {
    return { ok: false, message: `Missing secrets: ${config.missing.join(", ")}.` };
  }
  return testConnection(config);
}

export async function sweepUploads({ service }) {
  const { record } = await loadLimits(service);
  const config = readStorageConfig(storageOverrides(record));
  const sessions = asItems(
    await service.entities.UploadSession.filter({ status: "pending" }, { sort: "created_date", limit: 100 }),
  );
  let aborted = 0;
  for (const session of sessions) {
    const expired = session.expires_at ? new Date(session.expires_at).getTime() < Date.now() : false;
    if (!expired) continue;
    if (config.configured && session.upload_id) {
      await abortMultipartUpload(config, session.key, session.upload_id).catch(() => false);
    }
    await service.entities.UploadSession.update(session.id, {
      status: "expired",
      completed_at: new Date().toISOString(),
    });
    aborted += 1;
  }
  return { aborted };
}

// Deletion path shared by project and media removal.
export async function deleteStoredObjects(uris) {
  const config = readStorageConfig();
  if (!config.configured) return { deleted: 0 };
  let deleted = 0;
  for (const uri of uris) {
    const key = keyFromUri(uri);
    if (!key) continue;
    const ok = await deleteObject(config, key).catch(() => false);
    if (ok) deleted += 1;
  }
  return { deleted };
}