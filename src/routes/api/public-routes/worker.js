// Worker API. The single authorised AI processing machine (the owner's Windows 11 machine)
// calls this outbound-only endpoint. Nothing here is reachable from a browser, and no worker
// credential ever reaches a client.
//
// Auth: header `x-worker-token` must equal the WORKER_TOKEN secret. If WORKER_ID is set, the
// worker_id in the body must equal it, which pins the queue to exactly one machine.
//
// There is no cloud AI path. This route never transcribes, never plans an edit and never
// renders: it only hands out jobs, records progress and stores what the worker produced.
//
// Actions (POST JSON): poll, claim, progress, complete, fail, cleanup, log.
// Upload: POST multipart/form-data (action=upload, file) returns a private file_uri.

import { createFileRoute } from "@tanstack/react-router";
import { secrets } from "base44:runtime";
import { samaraToFreecut } from "@/lib/edl/freecut";
import { edlDurationFrames } from "@/lib/edl/samara";
import { JOB_KINDS, claimFilter, normalizeJobKind, selectClaimCandidate } from "@/lib/worker/claim-queue";
import { cleanupOutcome, completionRefusal, failBlock, progressBlock } from "@/lib/worker/job-lifecycle";
import { mergeLimits } from "@/lib/storage/limits";

const ACTIVE = ["queued", "downloading", "analysing", "rendering", "uploading", "cleaning"];
const HEAVY = ["downloading", "analysing", "rendering", "uploading", "cleaning"];
const LEASE_SECONDS = 15 * 60;
const MAX_ATTEMPTS = 3;
const MAX_LOG_LINES = 40;
const MAX_UPLOAD_BYTES = 90 * 1024 * 1024;

function json(body, status = 200) {
  return Response.json(body, { status });
}

function asItems(page) {
  return Array.isArray(page) ? page : page?.items ?? [];
}

function num(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function text(value, max = 120) {
  return typeof value === "string" ? value.slice(0, max) : undefined;
}

function isStale(job, now) {
  if (job.engine !== "production") return false;
  if (!ACTIVE.includes(job.status) || job.status === "queued") return false;
  const claimed = job.claimed_at ? new Date(job.claimed_at).getTime() : 0;
  if (!claimed) return true;
  return now - claimed > LEASE_SECONDS * 1000;
}

// A worker that stops mid-job must not block the queue forever: an expired lease puts the job
// back in the queue until its attempts run out, then fails it visibly.
async function reapStaleJobs(base44, now = Date.now()) {
  const jobs = asItems(await base44.entities.RenderJob.list({ sort: "created_date", limit: 50 }));
  const reaped = [];
  for (const job of jobs.filter((candidate) => isStale(candidate, now))) {
    const attempts = job.attempts ?? 0;
    if (attempts < MAX_ATTEMPTS) {
      await base44.entities.RenderJob.update(job.id, {
        status: "queued",
        stage: "queued",
        progress: 0,
        claimed_at: null,
        worker_id: "",
        message: `Lease expired; requeued for attempt ${attempts + 1} of ${MAX_ATTEMPTS}.`,
      });
      reaped.push({ id: job.id, action: "requeued" });
    } else {
      await base44.entities.RenderJob.update(job.id, {
        status: "failed",
        error: "The worker stopped responding and the lease expired.",
        cleaned_at: new Date().toISOString(),
        message: "Failed after the lease expired.",
      });
      await base44.entities.Project.update(job.project_id, { status: "failed" }).catch(() => {});
      reaped.push({ id: job.id, action: "failed" });
    }
  }
  return reaped;
}

async function findWorker(base44, workerId) {
  const workers = asItems(await base44.entities.Worker.list({ sort: "-last_seen_at", limit: 10 }));
  return workers.find((candidate) => candidate.worker_id === workerId) ?? workers[0] ?? null;
}

function telemetryOf(body) {
  const source = body?.telemetry ?? {};
  const out = {};
  const set = (key, value) => {
    if (value === undefined || value === null || value === "") return;
    out[key] = value;
  };
  const setNumber = (key, value) => {
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= 0) out[key] = parsed;
  };

  set("worker_version", text(source.worker_version, 40));
  set("machine", text(source.machine, 160));
  set("name", text(source.name, 80));
  set("model_id", text(source.model_id, 120));
  set("model_endpoint", text(source.model_endpoint, 240));
  set("model_status", ["ok", "unreachable", "unknown"].includes(source.model_status) ? source.model_status : undefined);
  set(
    "transcription_status",
    ["ok", "unreachable", "unknown"].includes(source.transcription_status) ? source.transcription_status : undefined,
  );
  set("render_status", ["ok", "unreachable", "unknown"].includes(source.render_status) ? source.render_status : undefined);
  set("gpu_name", text(source.gpu_name, 120));
  set("rust_engine_version", text(source.rust_engine_version, 40));
  set("ffmpeg_version", text(source.ffmpeg_version, 60));
  set("edl_version", text(source.edl_version, 40));
  set("transcription_engine", text(source.transcription_engine, 120));
  set("visual_engine", text(source.visual_engine, 120));
  set("last_restart_at", text(source.last_restart_at, 40));
  set("last_error", text(source.last_error, 500));
  if (Array.isArray(source.capabilities)) {
    out.capabilities = source.capabilities.filter((entry) => typeof entry === "string").slice(0, 20);
  }
  for (const key of [
    "model_latency_ms",
    "gpu_memory_total_mb",
    "gpu_memory_used_mb",
    "gpu_utilization_pct",
    "ram_total_mb",
    "ram_used_mb",
    "cpu_load_pct",
    "disk_free_gb",
    "queue_depth",
  ]) {
    setNumber(key, source[key]);
  }
  return out;
}

async function heartbeat(base44, workerId, patch = {}) {
  const existing = await findWorker(base44, workerId);
  const paused = existing?.paused === true;
  const status = paused ? "paused" : patch.status ?? existing?.status ?? "idle";
  const payload = {
    worker_id: workerId,
    engine: "production",
    status,
    paused,
    last_seen_at: new Date().toISOString(),
    ...(patch.telemetry ?? {}),
  };
  if ("current_job_id" in patch) payload.current_job_id = patch.current_job_id ?? "";
  if (patch.jobs_completed !== undefined) payload.jobs_completed = patch.jobs_completed;
  if (patch.last_success_at) payload.last_success_at = patch.last_success_at;
  if (existing) return base44.entities.Worker.update(existing.id, payload);
  return base44.entities.Worker.create({ name: "Windows worker", ...payload });
}

async function signedMedia(base44, assets, storage) {
  const out = [];
  for (const asset of assets) {
    try {
      // Files in the private bucket are signed directly; older Base44 private files still work.
      const signed_url =
        asset.storage_key && storage?.config?.configured
          ? (await storage.s3.signDownload(storage.config, asset.storage_key, 3600)).url
          : (
              await base44.integrations.Core.CreateFileSignedUrl({
                file_uri: asset.file_uri,
                expires_in: 3600,
              })
            ).signed_url;
      out.push({
        id: asset.id,
        name: asset.name,
        kind: asset.kind,
        mime_type: asset.mime_type,
        duration_seconds: asset.duration_seconds,
        width: asset.width,
        height: asset.height,
        fps: asset.fps,
        file_uri: asset.file_uri,
        storage_key: asset.storage_key ?? null,
        size_bytes: asset.size_bytes ?? null,
        url: signed_url,
        silences: asset.silences ?? [],
        scene_cuts: asset.scene_cuts ?? [],
      });
    } catch {
      out.push({ id: asset.id, name: asset.name, kind: asset.kind, file_uri: asset.file_uri, url: null });
    }
  }
  return out;
}

function normalizeEdl(raw, project) {
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.clips)) return null;
  const fps = num(raw.fps, project.fps || 30) || 30;
  const canvas =
    raw.canvas && num(raw.canvas.width) > 0
      ? {
          width: num(raw.canvas.width),
          height: num(raw.canvas.height),
          fps,
          backgroundColor: text(raw.canvas.backgroundColor, 20) ?? "#000000",
        }
      : {
          width: project.width || 1920,
          height: project.height || 1080,
          fps,
          backgroundColor: "#000000",
        };

  const tracks =
    Array.isArray(raw.tracks) && raw.tracks.length
      ? raw.tracks.slice(0, 12).filter((track) => track && track.id)
      : [
          { id: "v2", name: "Overlay", kind: "text", order: 0, locked: false, visible: true, muted: false },
          { id: "v1", name: "Main video", kind: "video", order: 1, locked: false, visible: true, muted: false },
          { id: "a1", name: "Audio", kind: "audio", order: 2, locked: false, visible: true, muted: false },
        ];
  const trackIds = new Set(tracks.map((track) => track.id));

  const clips = [];
  for (const clip of raw.clips.slice(0, 500)) {
    if (!clip || !trackIds.has(clip.trackId)) continue;
    const type = ["video", "audio", "image", "text"].includes(clip.type) ? clip.type : "video";
    const duration = Math.max(1, Math.round(num(clip.duration)));
    const sourceIn = Math.max(0, Math.round(num(clip.sourceIn)));
    clips.push({
      id: text(clip.id, 80) || `clip-${clips.length}`,
      trackId: clip.trackId,
      type,
      mediaId: clip.mediaId ? String(clip.mediaId) : undefined,
      start: Math.max(0, Math.round(num(clip.start))),
      duration,
      sourceIn,
      sourceOut: Math.max(sourceIn, Math.round(num(clip.sourceOut, sourceIn + duration))),
      speed: num(clip.speed, 1) || 1,
      volume: num(clip.volume, 0),
      fadeIn: num(clip.fadeIn, 0),
      fadeOut: num(clip.fadeOut, 0),
      transform: clip.transform ?? { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
      text:
        type === "text"
          ? {
              content: String(clip.text?.content ?? clip.label ?? "").slice(0, 500),
              fontSize: num(clip.text?.fontSize, Math.round(canvas.width * 0.045)),
              color: text(clip.text?.color, 20) ?? "#ffffff",
              align: text(clip.text?.align, 12) ?? "center",
              position: text(clip.text?.position, 12) ?? "middle",
              presetId: text(clip.text?.presetId, 40),
            }
          : null,
      role: clip.role === "caption" ? "caption" : type === "text" ? "title" : undefined,
      label: text(clip.label, 80),
      transitionIn: clip.transitionIn ?? null,
    });
  }
  if (!clips.length) return null;

  const media = Array.isArray(raw.media) ? raw.media.filter((entry) => entry && entry.id).slice(0, 200) : [];
  const captions = Array.isArray(raw.captions)
    ? raw.captions.slice(0, 500)
    : clips
        .filter((clip) => clip.role === "caption" && clip.text?.content)
        .map((clip) => ({
          id: `cap-${clip.id}`,
          clipId: clip.id,
          start: clip.start,
          end: clip.start + clip.duration,
          text: clip.text.content,
          language: project.language ?? "en",
          style: { fontSize: clip.text.fontSize, color: clip.text.color, align: clip.text.align },
        }));

  return {
    version: num(raw.version, 1) || 1,
    name: text(raw.name, 160) || project.name,
    mode: "ai",
    aspectRatio: text(raw.aspectRatio, 8) || project.aspect_ratio || "16:9",
    canvas,
    fps,
    media,
    tracks,
    clips,
    captions,
    markers: Array.isArray(raw.markers) ? raw.markers.slice(0, 200) : [],
    meta: raw.meta && typeof raw.meta === "object" ? raw.meta : {},
    unsupported: Array.isArray(raw.unsupported) ? raw.unsupported.map(String).slice(0, 50) : [],
  };
}

function provenanceOf(body, workerId, job) {
  const source = body?.provenance ?? {};
  const now = new Date().toISOString();
  const ids = Array.isArray(body?.source_asset_ids)
    ? body.source_asset_ids.filter((id) => typeof id === "string").slice(0, 100)
    : [];
  return {
    provider: "local_windows",
    worker_id: workerId,
    worker_version: text(source.worker_version, 40) ?? text(job.worker_version, 40) ?? null,
    model_id: text(source.model_id, 120) ?? text(job.model_id, 120) ?? null,
    transcription_engine: text(source.transcription_engine, 120) ?? null,
    visual_engine: text(source.visual_engine, 120) ?? null,
    rust_engine_version: text(source.rust_engine_version, 40) ?? null,
    edl_version: text(source.edl_version, 40) ?? null,
    render_engine: text(source.render_engine, 120) ?? null,
    source_asset_ids: ids,
    output_asset_id: text(body?.output_asset_id, 120) ?? null,
    started_at: job.claimed_at ?? null,
    finished_at: now,
  };
}

async function storeLogs(base44, workerId, body) {
  const lines = Array.isArray(body?.lines) ? body.lines.slice(0, MAX_LOG_LINES) : [];
  if (!lines.length) return 0;
  const records = lines
    .filter((line) => line && typeof line.message === "string")
    .map((line) => ({
      worker_id: workerId,
      job_id: text(line.job_id ?? body?.jobId, 80) ?? "",
      level: ["info", "warn", "error"].includes(line.level) ? line.level : "info",
      stage: text(line.stage, 40) ?? "",
      message: line.message.slice(0, 2000),
    }));
  if (!records.length) return 0;
  await base44.entities.WorkerLog.bulkCreate(records);
  return records.length;
}

async function handleUpload(request, base44) {
  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "invalid_form" }, 400);
  }
  const file = form.get("file");
  if (!(file instanceof File)) return json({ error: "file_required" }, 400);
  if (file.size > MAX_UPLOAD_BYTES) {
    return json(
      {
        error: "file_too_large",
        message: `The render is ${Math.round(file.size / 1024 / 1024)} MB. This endpoint accepts up to ${Math.round(
          MAX_UPLOAD_BYTES / 1024 / 1024,
        )} MB per request.`,
      },
      413,
    );
  }
  const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
  return json({ file_uri, name: file.name, size: file.size, content_type: file.type });
}

export const Route = createFileRoute("/api/public-routes/worker")({
  server: {
    handlers: {
      POST: async ({ request, context }) => {
        const expected = secrets.get("WORKER_TOKEN");
        if (!expected) {
          return json(
            {
              error: "worker_token_not_configured",
              message: "Set WORKER_TOKEN in the app's secrets to enable the local processing machine.",
            },
            503,
          );
        }
        const header = request.headers.get("x-worker-token") || (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
        if (header !== expected) return json({ error: "unauthorized" }, 401);

        const base44 = context.getBase44().asServiceRole;
        const contentType = request.headers.get("content-type") || "";
        if (contentType.includes("multipart/form-data")) {
          return handleUpload(request, base44);
        }

        let body;
        try {
          body = await request.json();
        } catch {
          return json({ error: "invalid_json" }, 400);
        }

        const action = String(body?.action || "");
        // Exactly one machine may drive processing. Its identity is a secret, so a worker
        // that cannot prove it is that machine gets nothing back.
        const pinnedId = secrets.get("WORKER_ID");
        if (!pinnedId) {
          return json(
            {
              error: "worker_id_not_configured",
              message: "Set WORKER_ID in the app's secrets to authorise the single processing machine.",
            },
            503,
          );
        }
        const workerId = String(body?.worker_id || "").slice(0, 80);
        if (workerId !== pinnedId) {
          return json(
            { error: "worker_not_authorised", message: "This worker id is not the authorised machine." },
            403,
          );
        }

        const worker = await findWorker(base44, workerId);
        const paused = worker?.paused === true;
        // Storage-plane helpers load only here, never in the browser bundle.
        const s3 = await import("@/lib/storage/s3.server");
        const storage = { s3, config: s3.readStorageConfig() };

        if (action === "heartbeat") {
          const updated = await heartbeat(base44, workerId, {
            status: body?.status,
            current_job_id: body?.current_job_id ?? "",
            jobs_completed: body?.jobs_completed,
            telemetry: telemetryOf(body),
          });
          if (Array.isArray(body?.lines) && body.lines.length) {
            await storeLogs(base44, workerId, body);
          }
          return json({
            worker: updated,
            paused,
            config: worker?.config ?? null,
            queue_depth: asItems(
              await base44.entities.RenderJob.filter({ status: "queued" }, { limit: 50 }),
            ).length,
          });
        }

        if (action === "poll") {
          const reaped = await reapStaleJobs(base44);
          const queued = asItems(await base44.entities.RenderJob.filter({ status: "queued" }, { sort: "created_date", limit: 50 }));
          await heartbeat(base44, workerId, {
            status: paused ? "paused" : queued.length ? "busy" : "idle",
            current_job_id: worker?.current_job_id ?? "",
            telemetry: telemetryOf(body),
          });
          return json({
            reaped,
            paused,
            queue_depth: queued.length,
            config: worker?.config ?? null,
            jobs: queued.map((job) => ({
              id: job.id,
              kind: job.kind,
              project_id: job.project_id,
              created_date: job.created_date,
              priority: job.priority ?? 0,
              brief: job.brief ?? "",
            })),
          });
        }

        if (action === "claim") {
          // Optional job_kind restricts the claim to one kind of job. Absent means any kind, so the
          // production worker keeps its current behaviour.
          const requestedKind = normalizeJobKind(body?.job_kind);
          if (requestedKind.error) {
            return json(
              {
                error: "invalid_job_kind",
                message: `job_kind must be one of: ${JOB_KINDS.join(", ")}.`,
              },
              400,
            );
          }
          const jobKind = requestedKind.kind;

          await reapStaleJobs(base44);
          if (paused) {
            await heartbeat(base44, workerId, { status: "paused", telemetry: telemetryOf(body) });
            return json({ job: null, reason: "paused", message: "The operator paused new job claims." });
          }

          const jobs = asItems(await base44.entities.RenderJob.list({ sort: "created_date", limit: 60 }));
          const running = jobs.find((job) => HEAVY.includes(job.status) && job.engine === "production");
          if (running) {
            await heartbeat(base44, workerId, { status: "busy", current_job_id: running.id, telemetry: telemetryOf(body) });
            return json({
              job: null,
              reason: "worker_busy",
              message: "Only one heavy job runs at a time. Finish and clean the current job first.",
            });
          }

          // The kind restriction goes into the database query, before any job is leased.
          const queued = asItems(
            await base44.entities.RenderJob.filter(claimFilter(jobKind), { sort: "created_date", limit: 60 }),
          );
          const next = selectClaimCandidate(queued, jobKind);
          if (!next) {
            await heartbeat(base44, workerId, { status: "idle", current_job_id: "", telemetry: telemetryOf(body) });
            return json({ job: null, reason: "queue_empty" });
          }

          // A diagnostic carries its own single audio file and touches no project.
          if (next.kind === "diagnostic") {
            const media = await signedMedia(
              base44,
              Array.isArray(next.payload?.media) ? next.payload.media : [],
              storage,
            );
            if (!media.length) {
              await base44.entities.RenderJob.update(next.id, {
                status: "failed",
                error: "The diagnostic job carries no audio file.",
                message: "Failed before download: no audio.",
                cleaned_at: new Date().toISOString(),
              });
              return json({ job: null, reason: "no_media", message: "The diagnostic job carries no audio file." });
            }
            const claimed = await base44.entities.RenderJob.update(next.id, {
              status: "downloading",
              stage: "downloading",
              progress: 5,
              engine: "production",
              provider: "local_windows",
              worker_id: workerId,
              worker_version: text(body?.telemetry?.worker_version, 40) ?? "",
              model_id: text(body?.telemetry?.model_id, 120) ?? "",
              claimed_at: new Date().toISOString(),
              attempts: (next.attempts ?? 0) + 1,
              message: "Local machine claimed the diagnostic transcription.",
            });
            await heartbeat(base44, workerId, {
              status: "busy",
              current_job_id: next.id,
              telemetry: telemetryOf(body),
            });
            return json({
              job: {
                ...claimed,
                payload: {
                  ...claimed.payload,
                  media,
                  project: { id: "diagnostic", name: "Worker diagnostic", fps: 30, language: "en" },
                },
              },
              config: worker?.config ?? null,
            });
          }

          const project = await base44.entities.Project.get(next.project_id).catch(() => null);
          if (!project) {
            await base44.entities.RenderJob.update(next.id, {
              status: "failed",
              error: "The job's project no longer exists.",
              message: "Failed before download: the project is missing.",
              cleaned_at: new Date().toISOString(),
            });
            return json({ job: null, reason: "project_missing", message: "The job's project no longer exists." });
          }

          const assets = asItems(
            await base44.entities.MediaAsset.filter({ project_id: project.id }, { sort: "created_date", limit: 60 }),
          );
          if (!assets.length) {
            await base44.entities.RenderJob.update(next.id, {
              status: "failed",
              error: "The project has no source media.",
              message: "Failed before download: no source media.",
              cleaned_at: new Date().toISOString(),
            });
            await base44.entities.Project.update(project.id, { status: "failed" }).catch(() => {});
            return json({ job: null, reason: "no_media", message: "The project has no source media." });
          }

          const media = await signedMedia(base44, assets, storage);
          const claimed = await base44.entities.RenderJob.update(next.id, {
            status: "downloading",
            stage: "downloading",
            progress: 5,
            engine: "production",
            provider: "local_windows",
            worker_id: workerId,
            worker_version: text(body?.telemetry?.worker_version, 40) ?? "",
            model_id: text(body?.telemetry?.model_id, 120) ?? "",
            claimed_at: new Date().toISOString(),
            attempts: (next.attempts ?? 0) + 1,
            message: "Local processing machine claimed the job.",
          });
          await heartbeat(base44, workerId, {
            status: "busy",
            current_job_id: next.id,
            telemetry: telemetryOf(body),
          });
          return json({
            job: {
              ...claimed,
              payload: {
                ...claimed.payload,
                project: {
                  id: project.id,
                  name: project.name,
                  aspect_ratio: project.aspect_ratio,
                  width: project.width,
                  height: project.height,
                  fps: project.fps,
                  language: project.language,
                  brief: claimed.brief ?? project.ai_brief ?? "",
                },
                media,
                output: { width: project.width, height: project.height, fps: project.fps },
              },
            },
            config: worker?.config ?? null,
          });
        }

        // ---- storage plane: large files move straight between the machine and the bucket ----
        if (action === "media_url") {
          if (!body?.jobId) return json({ error: "jobId_required" }, 400);
          const job = await base44.entities.RenderJob.get(body.jobId);
          if (job.worker_id && job.worker_id !== workerId) {
            return json({ error: "job_not_yours", message: "This job belongs to another worker." }, 403);
          }
          const assets = asItems(
            await base44.entities.MediaAsset.filter({ project_id: job.project_id }, { limit: 60 }),
          );
          const wanted = Array.isArray(body?.mediaIds) ? body.mediaIds.map(String) : null;
          const media = await signedMedia(
            base44,
            wanted ? assets.filter((asset) => wanted.includes(asset.id)) : assets,
            storage,
          );
          return json({ media });
        }

        if (action === "output_session") {
          if (!body?.jobId) return json({ error: "jobId_required" }, 400);
          const job = await base44.entities.RenderJob.get(body.jobId);
          if (job.worker_id !== workerId) {
            return json({ error: "job_not_yours", message: "This job belongs to another worker." }, 403);
          }
          if (["completed", "cancelled"].includes(job.status)) {
            return json({ error: "job_closed", message: "This job no longer accepts output." }, 409);
          }
          const config = storage.config;
          if (!config.configured) {
            return json({
              mode: "legacy",
              reason: "storage_not_configured",
              message: `Large renders need object storage. Missing secrets: ${config.missing.join(", ")}.`,
            });
          }
          const settings = asItems(await base44.entities.StorageSettings.list({ limit: 1 }))[0];
          const limits = mergeLimits(settings);
          const size = num(body?.size);
          if (size > limits.max_output_bytes) {
            return json(
              {
                error: "output_too_large",
                message: `The render is ${Math.round(size / 1024 / 1024)} MB; the configured maximum is ${Math.round(
                  limits.max_output_bytes / 1024 / 1024,
                )} MB.`,
              },
              413,
            );
          }
          const extension = String(body?.content_type || "").includes("webm") ? "webm" : "mp4";
          const key = `renders/${job.project_id}/${job.id}-${crypto.randomUUID().slice(0, 8)}.${extension}`;
          const partSize = limits.part_size_bytes;
          const contentType = String(body?.content_type || "video/mp4").slice(0, 80);
          const uploadId = await storage.s3.createMultipartUpload(config, key, contentType);
          const total = Math.max(1, Math.ceil(size / partSize));
          const parts = await Promise.all(
            Array.from({ length: Math.min(total, 25) }, async (_, index) => {
              const signed = await storage.s3.signPart(config, key, uploadId, index + 1, 3600);
              return { partNumber: index + 1, url: signed.url };
            }),
          );
          const session = await base44.entities.UploadSession.create({
            project_id: job.project_id,
            job_id: job.id,
            origin: "worker",
            key,
            upload_id: uploadId,
            mode: "multipart",
            name: String(body?.filename || `render.${extension}`).slice(0, 240),
            mime_type: contentType,
            size_bytes: size,
            part_size: partSize,
            parts_total: total,
            status: "pending",
            expires_at: new Date(Date.now() + 3600 * 1000).toISOString(),
            storage_provider: config.provider,
          });
          return json({
            mode: "multipart",
            sessionId: session.id,
            key,
            uploadId,
            partSize,
            partsTotal: total,
            parts,
            expiresIn: 3600,
          });
        }

        if (action === "output_part") {
          if (!body?.jobId || !body?.key || !body?.uploadId) {
            return json({ error: "jobId_required", message: "jobId, key and uploadId are required." }, 400);
          }
          const job = await base44.entities.RenderJob.get(body.jobId);
          if (job.worker_id !== workerId) {
            return json({ error: "job_not_yours", message: "This job belongs to another worker." }, 403);
          }
          const key = String(body.key);
          if (!key.startsWith(`renders/${job.project_id}/`)) {
            return json(
              { error: "invalid_output_key", message: "That key does not belong to this job's project." },
              422,
            );
          }
          const config = storage.config;
          if (!config.configured) {
            return json({ error: "storage_not_configured", message: "Object storage is not configured." }, 503);
          }
          const partNumber = Math.max(1, Math.min(10000, num(body?.partNumber)));
          const signed = await storage.s3.signPart(config, key, String(body.uploadId), partNumber, 3600);
          return json({ partNumber, url: signed.url });
        }

        if (action === "progress") {
          if (!body?.jobId) return json({ error: "jobId_required" }, 400);
          const current = await base44.entities.RenderJob.get(body.jobId);
          // A finished job is final. A progress call must never revive a cancelled, failed or
          // completed job, and the worker is told to stop so it can release the machine.
          const blocked = progressBlock(current);
          if (blocked) {
            await heartbeat(base44, workerId, { status: "idle", current_job_id: "", telemetry: telemetryOf(body) });
            return json({ job: current, ...blocked });
          }
          const status = ACTIVE.includes(body?.status) ? body.status : undefined;
          const progress = Math.max(0, Math.min(100, num(body?.progress)));
          const updated = await base44.entities.RenderJob.update(current.id, {
            ...(status ? { status } : {}),
            stage: text(body?.stage, 40) ?? status ?? "",
            progress,
            // Every progress call renews the lease, so a long render is never reaped mid-work.
            claimed_at: new Date().toISOString(),
            message: String(body?.message ?? "").slice(0, 500),
          });
          if (Array.isArray(body?.lines) && body.lines.length) {
            await storeLogs(base44, workerId, body);
          }
          await heartbeat(base44, workerId, { status: "busy", current_job_id: body.jobId, telemetry: telemetryOf(body) });
          return json({ job: updated });
        }

        if (action === "complete") {
          if (!body?.jobId) return json({ error: "jobId_required" }, 400);
          const job = await base44.entities.RenderJob.get(body.jobId);
          // A closed job accepts no result, and a delivered one is not delivered twice.
          const refusal = completionRefusal(job);
          if (refusal?.alreadyCompleted) return json({ job, alreadyCompleted: true });
          if (refusal?.error) {
            return json({ error: "job_closed", message: `This job is ${job.status} and accepts no result.` }, 409);
          }
          // A diagnostic returns a transcript, never a timeline: it must not touch the project.
          if (job.kind === "diagnostic") {
            const transcript = typeof body?.transcript === "string" ? body.transcript.slice(0, 200000) : "";
            const transcriptUri = body?.transcript_uri ? String(body.transcript_uri).slice(0, 2000) : null;
            if (!transcript && !transcriptUri) {
              return json(
                { error: "transcript_required", message: "A diagnostic must return its transcript." },
                422,
              );
            }
            const provenance = provenanceOf(body, workerId, job);
            const updated = await base44.entities.RenderJob.update(job.id, {
              status: "cleaning",
              stage: "cleaning",
              progress: 95,
              result_transcript: transcript,
              result_uri: transcriptUri,
              result_is_simulated: false,
              provider: "local_windows",
              worker_id: workerId,
              worker_version: provenance.worker_version ?? job.worker_version ?? "",
              model_id: provenance.model_id ?? job.model_id ?? "",
              source_asset_ids: provenance.source_asset_ids,
              provenance,
              message: "Local Whisper transcript received.",
            });
            await heartbeat(base44, workerId, { status: "busy", current_job_id: job.id, telemetry: telemetryOf(body) });
            return json({ job: updated });
          }

          const project = await base44.entities.Project.get(job.project_id);
          let resultUri = body?.result_uri ? String(body.result_uri).slice(0, 2000) : null;
          let resultSize = num(body?.result_size_bytes);
          let outputKey = null;
          const provenance = provenanceOf(body, workerId, job);

          // A render arrives as a multipart upload that went straight to the bucket. The object
          // is completed and measured here before the job is allowed to finish.
          if (body?.output?.key) {
            const config = storage.config;
            if (!config.configured) {
              return json(
                { error: "storage_not_configured", message: "Object storage is not configured." },
                503,
              );
            }
            outputKey = String(body.output.key);
            if (!outputKey.startsWith(`renders/${project.id}/`)) {
              return json(
                { error: "invalid_output_key", message: "The output key does not belong to this project." },
                422,
              );
            }
            if (body.output.uploadId && Array.isArray(body.output.parts) && body.output.parts.length) {
              await storage.s3.completeMultipartUpload(
                config,
                outputKey,
                String(body.output.uploadId),
                body.output.parts.map((part) => ({
                  partNumber: num(part.partNumber),
                  etag: String(part.etag),
                })),
              );
            }
            const head = await storage.s3.headObject(config, outputKey);
            if (!head.exists) {
              return json(
                { error: "output_missing", message: "The rendered file is not in storage." },
                422,
              );
            }
            resultUri = storage.s3.storageUri(outputKey);
            resultSize = head.size;
            const renderAsset = await base44.entities.MediaAsset.create({
              project_id: project.id,
              name: String(body.output.name || "render.mp4").slice(0, 240),
              kind: "video",
              source: "render",
              file_uri: resultUri,
              storage_key: outputKey,
              storage_provider: config.provider,
              mime_type: String(body.output.content_type || "video/mp4").slice(0, 120),
              size_bytes: head.size,
              status: "ready",
            });
            provenance.output_asset_id = renderAsset.id;
          }

          let edl = null;
          let timeline = null;
          let durationFrames = 0;
          let report = [];
          let version = null;

          if (body?.edl) {
            edl = normalizeEdl(body.edl, project);
            if (!edl) return json({ error: "invalid_edl", message: "The uploaded EDL has no usable clips." }, 422);

            const assets = asItems(
              await base44.entities.MediaAsset.filter({ project_id: project.id }, { limit: 100 }),
            );
            // The worker reports ids; storage uris and real durations always come from the
            // project's own media records, so the timeline can never point at a foreign file.
            const byId = new Map(assets.map((asset) => [asset.id, asset]));
            const seen = new Set();
            edl.media = edl.media.map((entry) => {
              const asset = byId.get(entry.id);
              if (!asset) return entry;
              seen.add(asset.id);
              return {
                ...entry,
                name: asset.name,
                uri: asset.file_uri,
                kind: asset.kind ?? entry.kind ?? "video",
                durationSeconds: asset.duration_seconds ?? entry.durationSeconds ?? 0,
                fps: asset.fps ?? edl.fps,
                width: asset.width ?? entry.width,
                height: asset.height ?? entry.height,
              };
            });
            for (const asset of assets) {
              if (seen.has(asset.id)) continue;
              edl.media.push({
                id: asset.id,
                name: asset.name,
                uri: asset.file_uri,
                kind: asset.kind ?? "video",
                durationSeconds: asset.duration_seconds ?? 0,
                fps: asset.fps ?? edl.fps,
                width: asset.width,
                height: asset.height,
              });
            }
            edl.clips = edl.clips.filter((clip) => !clip.mediaId || byId.has(clip.mediaId));

            const converted = samaraToFreecut(edl, { projectId: project.id, name: project.name });
            timeline = converted.timeline;
            report = converted.report ?? [];
            durationFrames = converted.durationFrames ?? edlDurationFrames(edl);
            if (!timeline.items.length) {
              return json({ error: "empty_timeline", message: "The uploaded EDL produced an empty timeline." }, 422);
            }

            const captionCount = edl.clips.filter((clip) => clip.role === "caption").length;
            await base44.entities.Project.update(project.id, {
              freecut_project: timeline,
              samara_edl: edl,
              duration_frames: durationFrames,
              duration_seconds: durationFrames / (edl.fps || project.fps || 30),
              caption_count: captionCount,
              unsupported: [...(edl.unsupported ?? []), ...report].slice(0, 50),
              last_saved_at: new Date().toISOString(),
            });

            version = await base44.entities.ProjectVersion.create({
              project_id: project.id,
              label: job.kind === "ai_edit" ? "Local AI edit" : "Local render",
              kind: job.kind === "ai_edit" ? "ai_edit" : "render",
              freecut_project: timeline,
              samara_edl: edl,
              duration_frames: durationFrames,
              note: `Produced on ${workerId} by the local processing machine.`,
            });

            // An AI edit becomes a versioned proposal the customer reviews and approves.
            // Only the record write is added here: authentication, claiming and the job
            // lifecycle are untouched.
            if (job.kind === "ai_edit") {
              const { recordProposal } = await import("@/lib/review/proposals.server");
              await recordProposal({
                service: base44,
                project,
                edl,
                source: "engine",
                engineRef: workerId,
                simulated: false,
              }).catch(() => null);
            }
          } else if (job.kind === "ai_edit") {
            return json({ error: "edl_required", message: "An AI edit must return its EDL." }, 422);
          }

          const now = new Date().toISOString();
          await base44.entities.Project.update(project.id, {
            ...(resultUri ? { preview_uri: resultUri, preview_is_simulated: false } : {}),
            ...(job.kind === "ai_edit" ? { mode: "ai" } : {}),
            status: resultUri || timeline ? "ready" : project.status,
            processing_provider: "local_windows",
            processing_worker_id: workerId,
            processing_model_id: provenance.model_id ?? "",
            processing_completed_at: now,
            provenance,
          });

          const nextStatus = resultUri ? "uploading" : "cleaning";
          const updated = await base44.entities.RenderJob.update(job.id, {
            status: nextStatus,
            stage: nextStatus,
            progress: resultUri ? 90 : 95,
            result_uri: resultUri,
            output_key: outputKey || "",
            result_size_bytes: resultSize || undefined,
            result_is_simulated: false,
            provider: "local_windows",
            worker_id: workerId,
            worker_version: provenance.worker_version ?? job.worker_version ?? "",
            model_id: provenance.model_id ?? job.model_id ?? "",
            source_asset_ids: provenance.source_asset_ids,
            output_asset_id: provenance.output_asset_id ?? "",
            provenance,
            project_version_id: version?.id ?? job.project_version_id ?? "",
            message: resultUri ? "Uploaded the rendered file." : "Finished without a rendered file.",
          });
          await heartbeat(base44, workerId, { status: "busy", current_job_id: job.id, telemetry: telemetryOf(body) });
          return json({ job: updated, versionId: version?.id ?? null, durationFrames });
        }

        if (action === "cleanup") {
          if (!body?.jobId) return json({ error: "jobId_required" }, 400);
          const job = await base44.entities.RenderJob.get(body.jobId);
          const now = new Date().toISOString();
          const outcome = cleanupOutcome(job);

          // Cleanup always releases the machine, but it only finishes a job that is still
          // running. A failed or cancelled job keeps its status, and a job that was already
          // cleaned up is not counted a second time.
          if (!outcome.changed) {
            const settled =
              outcome.status === "completed"
                ? job
                : await base44.entities.RenderJob.update(job.id, {
                    cleaned_at: job.cleaned_at ?? now,
                    message: outcome.message,
                  });
            const released = await heartbeat(base44, workerId, {
              status: "idle",
              current_job_id: "",
              telemetry: telemetryOf(body),
            });
            return json({
              job: settled,
              worker: released,
              ...(outcome.alreadyCompleted ? { alreadyCompleted: true } : {}),
            });
          }

          const updated = await base44.entities.RenderJob.update(job.id, {
            status: "completed",
            stage: "completed",
            progress: 100,
            completed_at: job.completed_at ?? now,
            cleaned_at: now,
            message: outcome.message,
          });
          await base44.entities.Project.update(job.project_id, { status: "ready" }).catch(() => {});
          const workerAfter = await heartbeat(base44, workerId, {
            status: "idle",
            current_job_id: "",
            jobs_completed: (worker?.jobs_completed ?? 0) + 1,
            last_success_at: now,
            telemetry: telemetryOf(body),
          });
          if (Array.isArray(body?.lines) && body.lines.length) {
            await storeLogs(base44, workerId, body);
          }
          return json({ job: updated, worker: workerAfter });
        }

        if (action === "fail") {
          if (!body?.jobId) return json({ error: "jobId_required" }, 400);
          const job = await base44.entities.RenderJob.get(body.jobId);
          // A finished job is final: a late failure report must not requeue or overwrite it.
          const failRefusal = failBlock(job);
          if (failRefusal) return json({ job, retryScheduled: false, ...failRefusal });
          const attempts = job.attempts ?? 0;
          const retryable = attempts < MAX_ATTEMPTS && body?.retry !== false;
          const error = String(body?.error ?? "Worker reported a failure").slice(0, 1000);
          const updated = await base44.entities.RenderJob.update(
            job.id,
            retryable
              ? {
                  status: "queued",
                  stage: "queued",
                  progress: 0,
                  claimed_at: null,
                  worker_id: "",
                  error,
                  message: `Failed on attempt ${attempts} of ${MAX_ATTEMPTS}; requeued for retry.`,
                }
              : {
                  status: "failed",
                  stage: "failed",
                  error,
                  message: String(body?.message ?? "").slice(0, 500),
                  cleaned_at: new Date().toISOString(),
                },
          );
          if (!retryable) {
            await base44.entities.Project.update(job.project_id, { status: "failed" }).catch(() => {});
          }
          if (Array.isArray(body?.lines) && body.lines.length) {
            await storeLogs(base44, workerId, body);
          }
          const workerAfter = await heartbeat(base44, workerId, {
            status: "idle",
            current_job_id: "",
            telemetry: { ...telemetryOf(body), last_error: error },
          });
          return json({ job: updated, retryScheduled: retryable, worker: workerAfter });
        }

        if (action === "log") {
          const stored = await storeLogs(base44, workerId, body);
          await heartbeat(base44, workerId, { telemetry: telemetryOf(body) });
          return json({ stored });
        }

        return json({ error: "unknown_action" }, 400);
      },
    },
  },
});