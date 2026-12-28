import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { samaraToFreecut, freecutToSamara } from "@/lib/edl/freecut";
import { ASPECT_PRESETS, createDemoEdl, createEmptyEdl, edlDurationFrames } from "@/lib/edl/samara";
import { buildEditPlan } from "@/lib/ai/edit-pipeline";
import { edlFromPlan } from "@/lib/ai/edl-from-plan";

const ACTIVE_STATUSES = ["queued", "downloading", "analysing", "rendering", "uploading", "cleaning"];
const MAX_CHECKPOINTS = 20;

function asItems(page) {
  return Array.isArray(page) ? page : page?.items ?? [];
}

async function getOwnedProject(base44, projectId) {
  return base44.entities.Project.get(projectId);
}

async function pruneVersions(base44, projectId) {
  const versions = asItems(
    await base44.entities.ProjectVersion.filter({ project_id: projectId }, { sort: "-created_date", limit: 60 }),
  );
  const stale = versions.slice(MAX_CHECKPOINTS);
  for (const version of stale) {
    await base44.entities.ProjectVersion.delete(version.id);
  }
  return Math.min(versions.length, MAX_CHECKPOINTS);
}

export const listWorkspace = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const base44 = context.getBase44();
    const [projectsPage, jobsPage, workersPage] = await Promise.all([
      base44.entities.Project.list({ sort: "-updated_date", limit: 60 }),
      base44.entities.RenderJob.list({ sort: "-created_date", limit: 20 }),
      base44.entities.Worker.list({ sort: "-last_seen_at", limit: 5 }),
    ]);
    const projects = asItems(projectsPage);
    return {
      projects,
      jobs: asItems(jobsPage),
      worker: asItems(workersPage)[0] ?? null,
      isAdmin: context.user.role === "admin",
      projectNames: Object.fromEntries(projects.map((p) => [p.id, p.name])),
    };
  });

export const getProjectWorkspace = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(z.object({ projectId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    let project;
    try {
      project = await getOwnedProject(base44, data.projectId);
    } catch (error) {
      if (error?.status === 404) return null;
      throw error;
    }
    if (!project) return null;
    const [mediaPage, versionsPage, jobsPage] = await Promise.all([
      base44.entities.MediaAsset.filter({ project_id: project.id }, { sort: "-created_date", limit: 100 }),
      base44.entities.ProjectVersion.filter({ project_id: project.id }, { sort: "-created_date", limit: 20 }),
      base44.entities.RenderJob.filter({ project_id: project.id }, { sort: "-created_date", limit: 10 }),
    ]);
    return {
      project,
      media: asItems(mediaPage),
      versions: asItems(versionsPage),
      jobs: asItems(jobsPage),
      isAdmin: context.user.role === "admin",
    };
  });

export const createProject = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      name: z.string().max(160).optional(),
      mode: z.enum(["ai", "manual"]).default("manual"),
      aspect_ratio: z.enum(["16:9", "9:16", "1:1", "4:5"]).default("16:9"),
      content_type: z.enum(["social", "interview", "course", "event"]).optional(),
      language: z.enum(["en", "ru"]).default("en"),
    }),
  )
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const fps = 30;
    const name = (data.name || "").trim() || "Untitled project";
    const edl = createEmptyEdl({ name, aspectRatio: data.aspect_ratio, fps, mode: data.mode });
    edl.meta = { mode: data.mode, captionLanguage: data.language };
    const { timeline, report } = samaraToFreecut(edl, { name });
    const project = await base44.entities.Project.create({
      name,
      mode: data.mode,
      status: "draft",
      aspect_ratio: data.aspect_ratio,
      content_type: data.content_type,
      language: data.language,
      width: ASPECT_PRESETS[data.aspect_ratio].width,
      height: ASPECT_PRESETS[data.aspect_ratio].height,
      fps,
      duration_frames: 0,
      duration_seconds: 0,
      caption_count: 0,
      freecut_project: timeline,
      samara_edl: edl,
      project_meta: { conversionReport: report },
      unsupported: report,
      version_count: 0,
      last_saved_at: new Date().toISOString(),
    });
    return project;
  });

export const updateProject = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      projectId: z.string().min(1),
      patch: z.object({
        name: z.string().max(160).optional(),
        description: z.string().max(2000).optional(),
        ai_brief: z.string().max(4000).optional(),
        aspect_ratio: z.enum(["16:9", "9:16", "1:1", "4:5"]).optional(),
        content_type: z.enum(["social", "interview", "course", "event"]).optional(),
        language: z.enum(["en", "ru"]).optional(),
        status: z.enum(["draft", "analysing", "ready", "rendering", "failed"]).optional(),
      }),
    }),
  )
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    await getOwnedProject(base44, data.projectId);
    return base44.entities.Project.update(data.projectId, data.patch);
  });

export const saveTimeline = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      projectId: z.string().min(1),
      timeline: z.object({}).passthrough(),
      edl: z.object({}).passthrough(),
      createCheckpoint: z.boolean().default(false),
      label: z.string().max(120).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const project = await getOwnedProject(base44, data.projectId);
    const fps = data.edl?.fps || project.fps || 30;
    const durationFrames = edlDurationFrames(data.edl);
    const captionCount = (data.edl?.clips ?? []).filter((clip) => clip.role === "caption").length;
    const savedAt = new Date().toISOString();

    await base44.entities.Project.update(project.id, {
      freecut_project: data.timeline,
      samara_edl: data.edl,
      duration_frames: durationFrames,
      duration_seconds: durationFrames / fps,
      caption_count: captionCount,
      unsupported: data.edl?.unsupported ?? [],
      last_saved_at: savedAt,
    });

    let versionId = null;
    if (data.createCheckpoint) {
      const version = await base44.entities.ProjectVersion.create({
        project_id: project.id,
        label: data.label || new Date(savedAt).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" }),
        kind: "checkpoint",
        freecut_project: data.timeline,
        samara_edl: data.edl,
        duration_frames: durationFrames,
      });
      versionId = version.id;
      const count = await pruneVersions(base44, project.id);
      await base44.entities.Project.update(project.id, { version_count: count });
    }
    return { savedAt, versionId, durationFrames };
  });

export const registerMedia = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      projectId: z.string().min(1),
      name: z.string().min(1).max(240),
      kind: z.enum(["video", "audio", "image"]).default("video"),
      file_uri: z.string().min(1),
      mime_type: z.string().max(120).optional(),
      size_bytes: z.number().nonnegative().optional(),
      duration_seconds: z.number().nonnegative().optional(),
      width: z.number().positive().optional(),
      height: z.number().positive().optional(),
      fps: z.number().positive().optional(),
      waveform: z.array(z.number()).max(600).optional(),
      silences: z.array(z.object({ start: z.number(), end: z.number() })).max(200).optional(),
      scene_cuts: z.array(z.number()).max(200).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    await getOwnedProject(base44, data.projectId);
    const asset = await base44.entities.MediaAsset.create({
      project_id: data.projectId,
      name: data.name,
      kind: data.kind,
      file_uri: data.file_uri,
      mime_type: data.mime_type,
      size_bytes: data.size_bytes,
      duration_seconds: data.duration_seconds ?? 0,
      width: data.width,
      height: data.height,
      fps: data.fps,
      waveform: data.waveform ?? [],
      silences: data.silences ?? [],
      scene_cuts: data.scene_cuts ?? [],
      analysis_version: (data.silences ?? []).length || (data.scene_cuts ?? []).length ? 1 : 0,
      status: "ready",
    });
    return asset;
  });

export const deleteMedia = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ mediaId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const asset = await base44.entities.MediaAsset.get(data.mediaId);
    await getOwnedProject(base44, asset.project_id);
    await base44.entities.MediaAsset.delete(asset.id);
    return { deleted: true };
  });

export const deleteProject = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ projectId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const project = await getOwnedProject(base44, data.projectId);
    await Promise.all([
      base44.entities.MediaAsset.deleteMany({ project_id: project.id }),
      base44.entities.RenderJob.deleteMany({ project_id: project.id }),
      base44.entities.ProjectVersion.deleteMany({ project_id: project.id }),
    ]);
    await base44.entities.Project.delete(project.id);
    return { deleted: true };
  });

export const queueRenderJob = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      projectId: z.string().min(1),
      kind: z.enum(["ai_edit", "final_render"]),
      brief: z.string().max(4000).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const project = await getOwnedProject(base44, data.projectId);
    const recent = asItems(
      await base44.entities.RenderJob.filter({ project_id: project.id }, { sort: "-created_date", limit: 10 }),
    );
    const active = recent.find((job) => ACTIVE_STATUSES.includes(job.status));
    if (active) {
      throw new Error("A job for this project is still running. Wait for it to finish or fail.");
    }
    const dirty = recent.find((job) => job.status === "completed" && !job.cleaned_at);
    if (dirty) {
      throw new Error("The worker has not cleaned the previous job's temporary files yet. Retry in a moment.");
    }

    const media = asItems(
      await base44.entities.MediaAsset.filter({ project_id: project.id }, { sort: "created_date", limit: 60 }),
    );
    if (data.kind === "ai_edit" && !media.length) {
      throw new Error("Upload footage before starting an AI edit.");
    }
    if (data.kind === "final_render" && !(project.freecut_project?.items ?? []).length) {
      throw new Error("The timeline is empty. Add clips before rendering.");
    }

    const brief = (data.brief ?? project.ai_brief ?? "").slice(0, 4000);
    const job = await base44.entities.RenderJob.create({
      project_id: project.id,
      kind: data.kind,
      status: "queued",
      progress: 0,
      engine: "production",
      brief,
      message: data.kind === "ai_edit" ? "Waiting for the worker to pick up the analysis." : "Waiting for the worker to pick up the render.",
      payload: {
        projectId: project.id,
        projectName: project.name,
        aspect_ratio: project.aspect_ratio,
        fps: project.fps,
        brief,
        edl: project.samara_edl,
        freecut_project: project.freecut_project,
        media: media.map((asset) => ({
          id: asset.id,
          name: asset.name,
          kind: asset.kind,
          file_uri: asset.file_uri,
          duration_seconds: asset.duration_seconds,
          width: asset.width,
          height: asset.height,
          fps: asset.fps,
        })),
      },
    });

    if (brief && brief !== project.ai_brief) {
      await base44.entities.Project.update(project.id, { ai_brief: brief });
    }
    await base44.entities.Project.update(project.id, {
      status: data.kind === "ai_edit" ? "analysing" : "rendering",
    });
    return job;
  });

export const cancelRenderJob = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ jobId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const job = await base44.entities.RenderJob.get(data.jobId);
    if (ACTIVE_STATUSES.includes(job.status)) {
      await base44.entities.RenderJob.update(job.id, {
        status: "cancelled",
        message: "Cancelled by the customer.",
        cleaned_at: new Date().toISOString(),
      });
      await base44.entities.Project.update(job.project_id, { status: "draft" });
    }
    return { cancelled: true };
  });

export const restoreVersion = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ versionId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const version = await base44.entities.ProjectVersion.get(data.versionId);
    const project = await getOwnedProject(base44, version.project_id);
    await base44.entities.ProjectVersion.create({
      project_id: project.id,
      label: "Before restore",
      kind: "restore",
      freecut_project: project.freecut_project,
      samara_edl: project.samara_edl,
      duration_frames: project.duration_frames,
    });
    const durationFrames = version.duration_frames ?? project.duration_frames ?? 0;
    await base44.entities.Project.update(project.id, {
      freecut_project: version.freecut_project,
      samara_edl: version.samara_edl,
      duration_frames: durationFrames,
      duration_seconds: durationFrames / (project.fps || 30),
      unsupported: version.samara_edl?.unsupported ?? [],
      last_saved_at: new Date().toISOString(),
    });
    return { restored: true };
  });

export const getJobs = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const base44 = context.getBase44();
    const [jobsPage, projectsPage] = await Promise.all([
      base44.entities.RenderJob.list({ sort: "-created_date", limit: 80 }),
      base44.entities.Project.list({ sort: "-updated_date", limit: 100 }),
    ]);
    return {
      jobs: asItems(jobsPage),
      projectNames: Object.fromEntries(asItems(projectsPage).map((p) => [p.id, p.name])),
      isAdmin: context.user.role === "admin",
    };
  });

// The test worker. It is an explicitly labelled simulator that exercises the real
// job contract and the real conversion layer. It never claims to render with FFmpeg.
export const runTestWorkerStep = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ jobId: z.string().optional() }))
  .handler(async ({ data, context }) => {
    if (context.user.role !== "admin") {
      throw new Error("Only the workspace operator can run the test worker.");
    }
    const base44 = context.getBase44().asServiceRole;
    const jobs = asItems(
      await base44.entities.RenderJob.list({ sort: "created_date", limit: 40 }),
    );
    const job = data.jobId
      ? jobs.find((candidate) => candidate.id === data.jobId)
      : jobs.find((candidate) => ACTIVE_STATUSES.includes(candidate.status));
    if (!job) return { job: null, message: "No active job." };

    const now = new Date().toISOString();
    const worker = { worker_id: "test-worker", engine: "test" };

    if (job.status === "queued") {
      const next = await base44.entities.RenderJob.update(job.id, {
        ...worker,
        status: "downloading",
        progress: 12,
        claimed_at: now,
        attempts: (job.attempts ?? 0) + 1,
        message: "Test worker claimed the job and is fetching source media.",
      });
      return { job: next };
    }

    if (job.status === "downloading") {
      const next = await base44.entities.RenderJob.update(job.id, {
        ...worker,
        status: job.kind === "ai_edit" ? "analysing" : "rendering",
        progress: 32,
        message:
          job.kind === "ai_edit"
            ? "Analysing the brief and planning a cut (test planner, no AI analysis)."
            : "Rendering with the test worker (no video is encoded).",
      });
      return { job: next };
    }

    if (job.status === "analysing") {
      const media = job.payload?.media ?? [];
      const project = await base44.entities.Project.get(job.project_id);
      const edl = createDemoEdl({
        media,
        brief: job.brief ?? "",
        aspectRatio: job.payload?.aspect_ratio ?? project.aspect_ratio ?? "16:9",
        fps: job.payload?.fps ?? project.fps ?? 30,
        language: project.language ?? "en",
      });
      edl.name = project.name;
      const { timeline, report } = samaraToFreecut(edl, { projectId: project.id, name: project.name });
      const durationFrames = edlDurationFrames(edl);
      await base44.entities.Project.update(project.id, {
        freecut_project: timeline,
        samara_edl: edl,
        duration_frames: durationFrames,
        duration_seconds: durationFrames / (edl.fps || 30),
        caption_count: 0,
        unsupported: [...(edl.unsupported ?? []), ...report],
        status: "ready",
        last_saved_at: now,
      });
      const version = await base44.entities.ProjectVersion.create({
        project_id: project.id,
        label: "Test worker edit",
        kind: "ai_edit",
        freecut_project: timeline,
        samara_edl: edl,
        duration_frames: durationFrames,
        note: "Deterministic demo cut produced by the labelled test worker.",
      });
      const next = await base44.entities.RenderJob.update(job.id, {
        ...worker,
        status: "uploading",
        progress: 74,
        project_version_id: version.id,
        message: "Edit plan applied to the project timeline.",
      });
      return { job: next };
    }

    if (job.status === "rendering") {
      const project = await base44.entities.Project.get(job.project_id);
      const media = job.payload?.media ?? [];
      const resultUri = project.preview_uri || media[0]?.file_uri || null;
      await base44.entities.Project.update(project.id, {
        preview_uri: resultUri,
        preview_is_simulated: true,
        thumbnail_url: project.thumbnail_url,
      });
      const next = await base44.entities.RenderJob.update(job.id, {
        ...worker,
        status: "uploading",
        progress: 76,
        result_uri: resultUri,
        result_is_simulated: true,
        message: "Test render uploaded (simulated: the source clip stands in for the export).",
      });
      return { job: next };
    }

    if (job.status === "uploading") {
      const next = await base44.entities.RenderJob.update(job.id, {
        ...worker,
        status: "cleaning",
        progress: 92,
        message: "Verifying temporary files before releasing the worker.",
      });
      return { job: next };
    }

    if (job.status === "cleaning") {
      const project = await base44.entities.Project.get(job.project_id);
      if (job.kind === "final_render") {
        const versions = asItems(
          await base44.entities.ProjectVersion.filter({ project_id: project.id }, { sort: "-created_date", limit: 5 }),
        );
        await base44.entities.ProjectVersion.create({
          project_id: project.id,
          label: "Simulated render",
          kind: "render",
          freecut_project: project.freecut_project,
          samara_edl: project.samara_edl,
          duration_frames: project.duration_frames,
          note: "Created by the test worker; no video was encoded.",
        });
        await base44.entities.Project.update(project.id, {
          status: "ready",
          version_count: versions.length + 1,
        });
      } else {
        await base44.entities.Project.update(project.id, { status: "ready" });
      }
      const next = await base44.entities.RenderJob.update(job.id, {
        ...worker,
        status: "completed",
        progress: 100,
        completed_at: now,
        cleaned_at: now,
        message: job.result_is_simulated
          ? "Test render complete (simulated)."
          : "Test edit complete.",
      });
      return { job: next };
    }

    return { job, message: "Job is not in a state the test worker advances." };
  });

export const saveWorkerHeartbeat = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const base44 = context.getBase44();
    const workers = asItems(await base44.entities.Worker.list({ limit: 1 }));
    if (workers[0]) {
      return base44.entities.Worker.update(workers[0].id, { last_seen_at: new Date().toISOString() });
    }
    return null;
  });

// The cloud AI edit. It runs in one request: transcribe the real uploaded audio, plan the cut
// from that transcript, validate every segment against the real durations, then write the
// FreeCut-shaped timeline and a recoverable version. No rendering happens here.
export const runAiEdit = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ projectId: z.string().min(1), brief: z.string().max(4000).optional() }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const project = await getOwnedProject(base44, data.projectId);

    const media = asItems(
      await base44.entities.MediaAsset.filter({ project_id: project.id }, { sort: "created_date", limit: 24 }),
    );
    const usable = media.filter((asset) => asset.kind === "video" || asset.kind === "audio");
    if (!usable.length) {
      throw new Error("Upload footage or audio before starting an AI edit.");
    }

    const recent = asItems(
      await base44.entities.RenderJob.filter({ project_id: project.id }, { sort: "-created_date", limit: 6 }),
    );
    if (recent.find((job) => ACTIVE_STATUSES.includes(job.status))) {
      throw new Error("A job for this project is still running. Wait for it to finish or fail.");
    }

    const brief = (data.brief ?? project.ai_brief ?? "").slice(0, 4000);
    const fps = project.fps || 30;
    const language = project.language ?? "en";

    const job = await base44.entities.RenderJob.create({
      project_id: project.id,
      kind: "ai_edit",
      status: "analysing",
      progress: 8,
      engine: "cloud",
      brief,
      attempts: 1,
      message: "Transcribing the uploaded audio.",
      payload: {
        projectId: project.id,
        media: usable.map((asset) => ({
          id: asset.id,
          name: asset.name,
          kind: asset.kind,
          file_uri: asset.file_uri,
          duration_seconds: asset.duration_seconds,
        })),
      },
    });
    await base44.entities.Project.update(project.id, { status: "analysing", ai_brief: brief });

    try {
      const { plan, planSource, transcriptSources } = await buildEditPlan({
        base44,
        project,
        media: usable,
        brief,
        language,
      });

      await base44.entities.RenderJob.update(job.id, {
        progress: 62,
        message:
          planSource === "transcript"
            ? `Planning the cut from ${transcriptSources} transcribed source${transcriptSources === 1 ? "" : "s"}.`
            : "No speech detected: pacing the cut from source durations and detected scenes.",
      });

      const edl = edlFromPlan({
        name: project.name,
        projectName: project.name,
        aspectRatio: project.aspect_ratio,
        fps,
        language,
        brief,
        media: usable,
        plan,
      });

      if (!edl.clips.length) {
        throw new Error("The edit plan produced no clips. Check the uploaded media and try again.");
      }

      const { timeline, report } = samaraToFreecut(edl, { projectId: project.id, name: project.name });
      const durationFrames = edlDurationFrames(edl);
      const savedAt = new Date().toISOString();

      await base44.entities.Project.update(project.id, {
        freecut_project: timeline,
        samara_edl: edl,
        duration_frames: durationFrames,
        duration_seconds: durationFrames / fps,
        caption_count: edl.captions.length,
        unsupported: [...(edl.unsupported ?? []), ...report],
        status: "ready",
        last_saved_at: savedAt,
      });

      const version = await base44.entities.ProjectVersion.create({
        project_id: project.id,
        label: planSource === "transcript" ? "AI edit · transcript" : "AI edit · paced",
        kind: "ai_edit",
        freecut_project: timeline,
        samara_edl: edl,
        duration_frames: durationFrames,
        note:
          planSource === "transcript"
            ? "Cut planned from a cloud transcription of the uploaded audio."
            : "No speech in the sources; cut paced from durations and detected scenes.",
      });

      const completedAt = new Date().toISOString();
      await base44.entities.RenderJob.update(job.id, {
        status: "completed",
        progress: 100,
        completed_at: completedAt,
        cleaned_at: completedAt,
        project_version_id: version.id,
        result_is_simulated: false,
        message:
          planSource === "transcript"
            ? `AI edit applied: ${edl.clips.length} clips and ${edl.captions.length} captions from a real transcript.`
            : "AI edit applied: no speech found, the cut is paced from source durations.",
      });

      return {
        jobId: job.id,
        versionId: version.id,
        clips: edl.clips.length,
        captions: edl.captions.length,
        planSource,
        transcriptSources,
        unsupported: edl.unsupported ?? [],
      };
    } catch (error) {
      await base44.entities.RenderJob.update(job.id, {
        status: "failed",
        error: String(error?.message ?? error).slice(0, 1000),
        message: "AI edit failed.",
        cleaned_at: new Date().toISOString(),
      }).catch(() => {});
      await base44.entities.Project.update(project.id, { status: "failed" }).catch(() => {});
      throw error;
    }
  });