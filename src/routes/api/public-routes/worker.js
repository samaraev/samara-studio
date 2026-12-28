// Worker API. The Windows worker calls this outbound-only endpoint; nothing here is
// reachable from the browser and no worker credential is ever sent to a client.
//
// Auth: header `x-worker-token` must equal the WORKER_TOKEN secret. If the secret is
// unset the endpoint answers 503 so the app keeps working with the labelled test worker.
//
// Actions (POST JSON): poll, claim, progress, complete, fail, cleanup.

import { createFileRoute } from "@tanstack/react-router";
import { secrets } from "base44:runtime";

const ACTIVE = ["queued", "downloading", "analysing", "rendering", "uploading", "cleaning"];
const LEASE_SECONDS = 15 * 60;
const MAX_ATTEMPTS = 3;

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

function json(body, status = 200) {
  return Response.json(body, { status });
}

function asItems(page) {
  return Array.isArray(page) ? page : page?.items ?? [];
}

async function heartbeat(base44, workerId, status, currentJobId) {
  const workers = asItems(await base44.entities.Worker.list({ limit: 1 }));
  const payload = {
    name: workerId || "Windows worker",
    machine: "Windows 11 · RTX 5070 Ti · 12 GB VRAM",
    engine: "production",
    status,
    last_seen_at: new Date().toISOString(),
    current_job_id: currentJobId,
    capabilities: ["ffmpeg", "whisper", "scene-detection", "render"],
  };
  if (workers[0]) return base44.entities.Worker.update(workers[0].id, payload);
  return base44.entities.Worker.create(payload);
}

async function signedMedia(base44, media) {
  const out = [];
  for (const asset of media ?? []) {
    try {
      const { signed_url } = await base44.integrations.Core.CreateFileSignedUrl({
        file_uri: asset.file_uri,
        expires_in: 3600,
      });
      out.push({ ...asset, url: signed_url });
    } catch {
      out.push({ ...asset, url: null });
    }
  }
  return out;
}

export const Route = createFileRoute("/api/public-routes/worker")({
  server: {
    handlers: {
      POST: async ({ request, context }) => {
        const expected = secrets.get("WORKER_TOKEN");
        if (!expected) {
          return json(
            { error: "worker_token_not_configured", message: "Set WORKER_TOKEN in the app's secrets to enable the production worker." },
            503,
          );
        }
        if (request.headers.get("x-worker-token") !== expected) {
          return json({ error: "unauthorized" }, 401);
        }

        let body;
        try {
          body = await request.json();
        } catch {
          return json({ error: "invalid_json" }, 400);
        }
        const action = String(body?.action || "");
        const workerId = String(body?.worker_id || "windows-worker").slice(0, 80);
        const base44 = context.getBase44().asServiceRole;

        if (action === "poll") {
          const reaped = await reapStaleJobs(base44);
          const jobs = asItems(await base44.entities.RenderJob.list({ sort: "created_date", limit: 50 }));
          const queued = jobs.filter((job) => job.status === "queued");
          await heartbeat(base44, workerId, queued.length ? "busy" : "idle", null);
          return json({
            reaped,
            jobs: queued.map((job) => ({
              id: job.id,
              kind: job.kind,
              project_id: job.project_id,
              created_date: job.created_date,
              brief: job.brief ?? "",
            })),
          });
        }

        if (action === "claim") {
          await reapStaleJobs(base44);
          const jobs = asItems(await base44.entities.RenderJob.list({ sort: "created_date", limit: 50 }));
          const running = jobs.find((job) => ACTIVE.includes(job.status) && job.status !== "queued");
          if (running) {
            return json({ job: null, reason: "worker_busy", message: "Finish and clean the current job first." });
          }
          const queued = jobs.find((job) => job.status === "queued");
          if (!queued) return json({ job: null, reason: "queue_empty" });

          const project = await base44.entities.Project.get(queued.project_id).catch(() => null);
          const media = await signedMedia(base44, queued.payload?.media ?? []);
          const claimed = await base44.entities.RenderJob.update(queued.id, {
            status: "downloading",
            progress: 5,
            engine: "production",
            worker_id: workerId,
            claimed_at: new Date().toISOString(),
            attempts: (queued.attempts ?? 0) + 1,
            message: "Worker claimed the job.",
          });
          await heartbeat(base44, workerId, "busy", queued.id);
          return json({
            job: {
              ...claimed,
              payload: {
                ...claimed.payload,
                media,
                output: { width: project?.width, height: project?.height, fps: project?.fps },
              },
            },
          });
        }

        if (action === "progress") {
          if (!body?.jobId) return json({ error: "jobId_required" }, 400);
          const status = ACTIVE.includes(body?.status) ? body.status : undefined;
          const progress = Math.max(0, Math.min(100, Number(body?.progress) || 0));
          const updated = await base44.entities.RenderJob.update(body.jobId, {
            ...(status ? { status } : {}),
            progress,
            // Every progress call renews the lease, so a long render is never reaped mid-work.
            claimed_at: new Date().toISOString(),
            message: String(body?.message ?? "").slice(0, 500),
          });
          await heartbeat(base44, workerId, "busy", body.jobId);
          return json({ job: updated });
        }

        if (action === "complete") {
          if (!body?.jobId) return json({ error: "jobId_required" }, 400);
          const job = await base44.entities.RenderJob.get(body.jobId);
          const project = await base44.entities.Project.get(job.project_id);
          const resultUri = body?.result_uri ? String(body.result_uri).slice(0, 2000) : null;
          const nextStatus = resultUri ? "uploading" : "cleaning";
          const updated = await base44.entities.RenderJob.update(job.id, {
            status: nextStatus,
            progress: resultUri ? 90 : 95,
            result_uri: resultUri,
            result_is_simulated: false,
            message: resultUri ? "Uploaded the rendered file." : "Finished without a file.",
          });
          if (resultUri) {
            await base44.entities.Project.update(project.id, {
              preview_uri: resultUri,
              preview_is_simulated: false,
              status: "ready",
            });
          }
          return json({ job: updated });
        }

        if (action === "cleanup") {
          if (!body?.jobId) return json({ error: "jobId_required" }, 400);
          const job = await base44.entities.RenderJob.get(body.jobId);
          const now = new Date().toISOString();
          const updated = await base44.entities.RenderJob.update(job.id, {
            status: "completed",
            progress: 100,
            completed_at: now,
            cleaned_at: now,
            message: "Temporary files cleaned and verified.",
          });
          await base44.entities.Project.update(job.project_id, { status: "ready" });
          await heartbeat(base44, workerId, "idle", null);
          return json({ job: updated });
        }

        if (action === "fail") {
          if (!body?.jobId) return json({ error: "jobId_required" }, 400);
          const job = await base44.entities.RenderJob.get(body.jobId);
          const attempts = job.attempts ?? 0;
          const retryable = attempts < MAX_ATTEMPTS && body?.retry !== false;
          const error = String(body?.error ?? "Worker reported a failure").slice(0, 1000);
          const updated = await base44.entities.RenderJob.update(
            job.id,
            retryable
              ? {
                  status: "queued",
                  progress: 0,
                  claimed_at: null,
                  worker_id: "",
                  error,
                  message: `Failed on attempt ${attempts} of ${MAX_ATTEMPTS}; requeued for retry.`,
                }
              : {
                  status: "failed",
                  error,
                  message: String(body?.message ?? "").slice(0, 500),
                  cleaned_at: new Date().toISOString(),
                },
          );
          if (!retryable) {
            await base44.entities.Project.update(job.project_id, { status: "failed" });
          }
          await heartbeat(base44, workerId, "idle", null);
          return json({ job: updated, retryScheduled: retryable });
        }

        return json({ error: "unknown_action" }, 400);
      },
    },
  },
});