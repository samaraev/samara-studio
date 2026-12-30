import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { secrets } from "base44:runtime";
import { requireUser } from "@/lib/auth-middleware";
import { requireOwner } from "@/lib/admin-middleware";
import { isOwner } from "@/lib/admin";
import { assertActive } from "@/lib/account/suspension";
import { samaraToFreecut, freecutToSamara } from "@/lib/edl/freecut";
import { normaliseSettings, settingsBrief, settingsSnapshot } from "@/lib/edit/settings";
import { editSettingsSchema } from "@/lib/edit/settings-schema";
import { accountState } from "@/lib/commerce/credits";
import { ASPECT_PRESETS, createDemoEdl, createEmptyEdl, edlDurationFrames } from "@/lib/edl/samara";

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
    const [projectsPage, jobsPage, workerRecord] = await Promise.all([
      base44.entities.Project.list({ sort: "-updated_date", limit: 60 }),
      base44.entities.RenderJob.list({ sort: "-created_date", limit: 20 }),
      readWorker(context.getBase44().asServiceRole),
    ]);
    const projects = asItems(projectsPage);
    const jobs = asItems(jobsPage);
    const isAdmin = isOwner(context.user);

    // The wallet is read server-side so the dashboard never guesses a balance.
    const commerce = await import("@/lib/commerce/ledger.server");
    const service = context.getBase44().asServiceRole;
    const settings = await commerce.readSettings(service);
    const account = await commerce.accountFor(service, context.user.id, {
      email: context.user.email,
      currency: settings.currency,
    });

    // Customer-facing extras: what is waiting for review, what happened lately, what was bought.
    const projectIds = projects.map((project) => project.id);
    const [proposalPage, notificationPage, orderPage] = await Promise.all([
      projectIds.length
        ? service.entities.EditProposal.filter(
            { project_id: { $in: projectIds }, status: "awaiting_review" },
            { limit: 40 },
          )
        : Promise.resolve({ items: [] }),
      service.entities.CustomerNotification.filter(
        { user_id: context.user.id },
        { sort: "-created_date", limit: 8 },
      ),
      service.entities.Order.filter({ user_id: context.user.id }, { sort: "-created_date", limit: 5 }),
    ]);
    const pendingReview = asItems(proposalPage);
    const notifications = asItems(notificationPage);
    const orders = asItems(orderPage);
    const { notifyCustomer } = await import("@/lib/notifications/notify");
    await notifyCustomer({
      service,
      kind: "account_created",
      user: { id: context.user.id, email: context.user.email },
      lang: context.user.language ?? "en",
      dedupeId: context.user.id,
    }).catch(() => null);

    return {
      projects,
      pendingReview,
      notifications,
      orders,
      jobs,
      // The processing machine is operator infrastructure: a customer's dashboard never receives it.
      worker: isAdmin ? workerRecord : null,
      isAdmin,
      projectNames: Object.fromEntries(projects.map((p) => [p.id, p.name])),
      wallet: {
        balance: accountState(account).balance,
        reserved: accountState(account).reserved,
        available: accountState(account).available,
        creditsPerVideo: settings.tokens_per_video ?? 1,
        tokensPerVideo: settings.tokens_per_video ?? 1,
        enforce: settings.enforce_token_balance === true,
        currency: settings.currency ?? "EUR",
      },
      buckets: {
        processing: projects.filter((project) => ["analysing", "rendering"].includes(project.status)).length,
        delivered: projects.filter((project) => Boolean(project.preview_uri)).length,
        failed: projects.filter((project) => project.status === "failed").length,
        drafts: projects.filter((project) => project.status === "draft").length,
      },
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
    const workerRecord = await readWorker(context.getBase44().asServiceRole);
    // A job that reached a terminal state settles or releases its credit hold the moment the
    // customer opens the project, so the wallet never drifts from the job. Only terminal jobs are
    // examined, so a poll never writes anything while a job is still running.
    const terminalJobs = asItems(jobsPage).filter((job) =>
      ["completed", "failed", "cancelled"].includes(job.status),
    );
    if (terminalJobs.length) {
      const { reconcileUserJobs } = await import("@/lib/commerce/reconcile.server");
      const commerceSettings = await (await import("@/lib/commerce/ledger.server")).readSettings(
        context.getBase44().asServiceRole,
      );
      await reconcileUserJobs({
        service: context.getBase44().asServiceRole,
        settings: commerceSettings,
        jobs: terminalJobs,
        actorEmail: context.user.email,
      }).catch(() => null);
      // Terminal jobs notify once per job, deduplicated on the job id.
      const { notifyCustomer } = await import("@/lib/notifications/notify");
      for (const job of terminalJobs.slice(0, 5)) {
        const kind =
          job.status === "completed" && (job.result_uri || job.output_key)
            ? job.kind === "final_render"
              ? "delivery_available"
              : "render_completed"
            : "processing_failed";
        await notifyCustomer({
          service: context.getBase44().asServiceRole,
          kind,
          user: { id: context.user.id, email: context.user.email },
          projectId: project.id,
          projectName: project.name,
          lang: project.language ?? "en",
          dedupeId: job.id,
        }).catch(() => null);
      }
    }
    return {
      project,
      media: asItems(mediaPage),
      versions: asItems(versionsPage),
      jobs: asItems(jobsPage),
      worker: isOwner(context.user) ? workerRecord : workerSummary(workerRecord),
      isAdmin: isOwner(context.user),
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
      preset: z.string().max(40).optional(),
      // Validated at creation too, so a project never starts life with a settings object the panel
      // would refuse.
      edit_settings: editSettingsSchema.optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    assertActive(context.user);
    const base44 = context.getBase44();
    const presetId = data.preset ?? "social";
    const settings = data.edit_settings
      ? normaliseSettings(data.edit_settings, { presetId })
      : normaliseSettings({}, { presetId });
    const fps = 30;
    const name = (data.name || "").trim() || "Untitled project";
    // One aspect for the canvas, the EDL and the stored preference.
    const aspect = data.edit_settings ? settings.video.aspect : data.aspect_ratio;
    const edl = createEmptyEdl({ name, aspectRatio: aspect, fps, mode: data.mode });
    edl.meta = { mode: data.mode, captionLanguage: data.language };
    const { timeline, report } = samaraToFreecut(edl, { name });
    const project = await base44.entities.Project.create({
      name,
      mode: data.mode,
      preset: presetId,
      edit_settings: settings,
      settings_version: 1,
      settings_updated_at: new Date().toISOString(),
      status: "draft",
      aspect_ratio: aspect,
      content_type: data.content_type,
      language: data.language,
      width: ASPECT_PRESETS[aspect].width,
      height: ASPECT_PRESETS[aspect].height,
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
        preset: z.string().max(40).optional(),
        edit_settings: z.object({}).passthrough().optional(),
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

// The settings panel saves here. Every value is validated on the server and normalised, so a stored
// project can never hold a preference the pipeline would silently ignore. A running job is never
// changed: the customer is told to wait for it instead.
export const saveEditSettings = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      projectId: z.string().min(1),
      settings: editSettingsSchema,
      preset: z.string().max(40).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const project = await getOwnedProject(base44, data.projectId);
    const active = asItems(
      await base44.entities.RenderJob.filter({ project_id: project.id }, { sort: "-created_date", limit: 5 }),
    ).find((job) => ACTIVE_STATUSES.includes(job.status));
    if (active) {
      throw new Error("Processing is running. Settings can be changed when it finishes.");
    }
    const presetId = data.preset ?? project.preset ?? "social";
    const settings = normaliseSettings(data.settings, { presetId });
    const settingsVersion = (project.settings_version ?? 0) + 1;
    const savedAt = new Date().toISOString();
    await base44.entities.Project.update(project.id, {
      preset: presetId,
      edit_settings: settings,
      aspect_ratio: settings.video.aspect,
      width: ASPECT_PRESETS[settings.video.aspect].width,
      height: ASPECT_PRESETS[settings.video.aspect].height,
      ai_brief: settingsBrief(presetId, settings),
      settings_version: settingsVersion,
      settings_updated_at: savedAt,
    });
    return { settings, settings_version: settingsVersion, saved_at: savedAt };
  });

// What this video will cost, from the authoritative ledger. Nothing here reserves: the hold is
// placed only when the job is queued.
export const getEditQuote = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(z.object({ projectId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    await getOwnedProject(context.getBase44(), data.projectId);
    const service = context.getBase44().asServiceRole;
    const commerce = await import("@/lib/commerce/ledger.server");
    const { holdCredits } = await import("@/lib/commerce/cost-model");
    const { isChargeable } = await import("@/lib/commerce/billing");
    const settings = await commerce.readSettings(service);
    const account = await commerce.accountFor(service, context.user.id, {
      email: context.user.email,
      currency: settings.currency,
    });
    const state = accountState(account);
    const enforce = settings.enforce_token_balance === true;
    const credits =
      isChargeable("ai_edit") && enforce
        ? holdCredits({ model: settings.cost_model, flatCredits: settings.tokens_per_video })
        : 0;
    return {
      credits,
      enforce,
      balance: state.balance,
      reserved: state.reserved,
      available: state.available,
      after: Math.max(0, state.available - credits),
      short: Math.max(0, credits - state.available),
      currency: settings.currency ?? "EUR",
    };
  });

// The create flow's own read: the project, its latest AI edit and whether a review exists.
export const getEditRun = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(z.object({ projectId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    let project;
    try {
      project = await base44.entities.Project.get(data.projectId);
    } catch (error) {
      if (error?.status === 404) return null;
      throw error;
    }
    if (!project) return null;
    // Proposals are written by the processing machine, so they are read with the service role once
    // the caller has been shown to own the project. Everything else stays on the caller's rules.
    const service = context.getBase44().asServiceRole;
    const [jobsPage, proposalPage, mediaCount, worker] = await Promise.all([
      base44.entities.RenderJob.filter(
        { project_id: project.id, kind: "ai_edit" },
        { sort: "-created_date", limit: 3 },
      ),
      service.entities.EditProposal.filter({ project_id: project.id }, { sort: "-created_date", limit: 1 }),
      base44.entities.MediaAsset.count({ project_id: project.id }),
      readWorker(service),
    ]);
    const seen = worker?.last_seen_at ? new Date(worker.last_seen_at).getTime() : 0;
    return {
      project,
      job: asItems(jobsPage)[0] ?? null,
      proposal: asItems(proposalPage)[0] ?? null,
      mediaCount,
      workerOnline: Boolean(worker) && worker.paused !== true && Date.now() - seen < 90 * 1000,
    };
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
    assertActive(context.user);
    const base44 = context.getBase44();
    const ownerProject = await getOwnedProject(base44, data.projectId);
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
    const { notifyCustomer } = await import("@/lib/notifications/notify");
    await notifyCustomer({
      service: context.getBase44().asServiceRole,
      kind: "upload_confirmed",
      user: { id: context.user.id, email: context.user.email },
      projectId: data.projectId,
      projectName: ownerProject.name,
      lang: ownerProject.language ?? "en",
      dedupeId: asset.id,
      vars: { file: data.name },
    }).catch(() => null);
    return asset;
  });

export const deleteMedia = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ mediaId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const asset = await base44.entities.MediaAsset.get(data.mediaId);
    await getOwnedProject(base44, asset.project_id);
    // Remove the object too, so deleting a clip actually frees the storage it held.
    const { deleteStoredObjects } = await import("@/lib/storage/service.server");
    await deleteStoredObjects([asset.file_uri]).catch(() => ({ deleted: 0 }));
    await base44.entities.MediaAsset.delete(asset.id);
    return { deleted: true };
  });

export const deleteProject = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ projectId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const base44 = context.getBase44();
    const project = await getOwnedProject(base44, data.projectId);
    const assets = asItems(await base44.entities.MediaAsset.filter({ project_id: project.id }, { limit: 200 }));
    const { deleteStoredObjects } = await import("@/lib/storage/service.server");
    await deleteStoredObjects([...assets.map((asset) => asset.file_uri), project.preview_uri]).catch(() => ({
      deleted: 0,
    }));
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
      priority: z.number().int().min(0).max(100).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    assertActive(context.user);
    const base44 = context.getBase44();
    const project = await getOwnedProject(base44, data.projectId);
    // Approval gates the final render. A proposal waiting for review blocks it, so an
    // unapproved cut can never be rendered and billed.
    if (data.kind === "final_render") {
      const pendingProposals = asItems(
        await context.getBase44().asServiceRole.entities.EditProposal.filter(
          { project_id: project.id, status: "awaiting_review" },
          { limit: 1 },
        ),
      );
      if (pendingProposals.length) {
        throw new Error("Approve the edit proposal before rendering the final video.");
      }
    }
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

    // Credits are held while a job runs, never spent at submission. The charge happens only when the
    // worker reports completed processing, so a failed or cancelled job costs nothing.
    const commerce = await import("@/lib/commerce/ledger.server");
    const { holdCredits: holdCost } = await import("@/lib/commerce/cost-model");
    const { isChargeable } = await import("@/lib/commerce/billing");
    const service = context.getBase44().asServiceRole;
    const settings = await commerce.readSettings(service);
    const holdAmount =
      isChargeable(data.kind) && settings.enforce_token_balance === true
        ? holdCost({ model: settings.cost_model, flatCredits: settings.tokens_per_video })
        : 0;
    if (holdAmount > 0) {
      const account = await commerce.accountFor(service, context.user.id, {
        email: context.user.email,
        currency: settings.currency,
      });
      const available = Math.max(0, Number(account.balance ?? 0) - Number(account.reserved ?? 0));
      if (available < holdAmount) {
        throw new Error(
          `This video costs ${holdAmount} ${holdAmount === 1 ? "credit" : "credits"} and you have ${available} available. Top up your balance to start the edit.`,
        );
      }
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
    // The settings are frozen here, once. A later preference change never reaches this run, and the
    // job keeps its own copy for historical review.
    const presetId = project.preset ?? "social";
    const snapshot = settingsSnapshot(project.edit_settings, {
      presetId,
      projectVersion: project.settings_version ?? 0,
    });
    const job = await base44.entities.RenderJob.create({
      project_id: project.id,
      kind: data.kind,
      status: "queued",
      stage: "queued",
      progress: 0,
      engine: "production",
      provider: "local_windows",
      priority: isOwner(context.user) ? data.priority ?? 0 : 0,
      brief,
      settings_snapshot: snapshot,
      settings_version: snapshot.project_settings_version,
      message: data.kind === "ai_edit" ? "Waiting for the worker to pick up the analysis." : "Waiting for the worker to pick up the render.",
      payload: {
        projectId: project.id,
        projectName: project.name,
        aspect_ratio: project.aspect_ratio,
        fps: project.fps,
        brief,
        edl: project.samara_edl,
        freecut_project: project.freecut_project,
        preset: project.preset ?? "",
        settings: project.edit_settings ?? {},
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

    if (holdAmount > 0) {
      const hold = await commerce.placeHold({
        service,
        userId: context.user.id,
        credits: holdAmount,
        refId: job.id,
        note: `Held for ${project.name}`,
        actorEmail: context.user.email,
      });
      if (!hold.ok) {
        await base44.entities.RenderJob.update(job.id, {
          status: "failed",
          error: "Credit hold refused.",
          message: "Your available credits changed before the edit started.",
        });
        throw new Error("Your available credits changed. Top up and try again.");
      }
    }

    if (brief && brief !== project.ai_brief) {
      await base44.entities.Project.update(project.id, { ai_brief: brief });
    }
    await base44.entities.Project.update(project.id, {
      status: data.kind === "ai_edit" ? "analysing" : "rendering",
    });
    const { notifyCustomer } = await import("@/lib/notifications/notify");
    await notifyCustomer({
      service,
      kind: "processing_started",
      user: { id: context.user.id, email: context.user.email },
      projectId: project.id,
      projectName: project.name,
      lang: project.language ?? "en",
      dedupeId: job.id,
    }).catch(() => null);
    return job;
  });

// A diagnostic job is the only way to prove the local Whisper path works without touching a
// customer project: one short audio file in, one transcript out, nothing else.
export const queueDiagnosticJob = createServerFn({ method: "POST" })
  .middleware([requireUser, requireOwner])
  .validator(
    z.object({
      name: z.string().min(1).max(240),
      file_uri: z.string().min(1),
      mime_type: z.string().max(120).optional(),
      size_bytes: z.number().nonnegative().max(50 * 1024 * 1024).optional(),
      duration_seconds: z.number().nonnegative().optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    if (!isOwner(context.user)) {
      throw new Error("Only the workspace operator can run a diagnostic.");
    }
    const service = context.getBase44().asServiceRole;
    const existing = asItems(
      await service.entities.RenderJob.filter({ kind: "diagnostic" }, { sort: "-created_date", limit: 5 }),
    );
    if (existing.some((job) => ACTIVE_STATUSES.includes(job.status))) {
      throw new Error("A diagnostic test is already running. Wait for it to finish.");
    }
    return service.entities.RenderJob.create({
      project_id: "diagnostic",
      kind: "diagnostic",
      status: "queued",
      stage: "queued",
      progress: 0,
      engine: "production",
      provider: "local_windows",
      brief: "Diagnostic: transcribe this audio with the local Whisper engine.",
      message: "Waiting for the local machine to run the transcription test.",
      payload: {
        project: { id: "diagnostic", name: "Worker diagnostic", fps: 30, language: "en" },
        media: [
          {
            id: `diag-${Date.now()}`,
            name: data.name,
            kind: "audio",
            file_uri: data.file_uri,
            mime_type: data.mime_type,
            size_bytes: data.size_bytes,
            duration_seconds: data.duration_seconds ?? 0,
          },
        ],
      },
    });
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
      if (job.project_id !== "diagnostic") {
        await base44.entities.Project.update(job.project_id, { status: "draft" });
      }
      // A cancelled job is never charged: its hold is released immediately.
      const { reconcileUserJobs } = await import("@/lib/commerce/reconcile.server");
      const settings = await (await import("@/lib/commerce/ledger.server")).readSettings(
        context.getBase44().asServiceRole,
      );
      await reconcileUserJobs({
        service: context.getBase44().asServiceRole,
        settings,
        jobs: [{ ...job, status: "cancelled" }],
        actorEmail: context.user.email,
      }).catch(() => null);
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
      isAdmin: isOwner(context.user),
    };
  });

// The test worker. It is an explicitly labelled simulator that exercises the real
// job contract and the real conversion layer. It never claims to render with FFmpeg.
export const runTestWorkerStep = createServerFn({ method: "POST" })
  .middleware([requireUser, requireOwner])
  .validator(z.object({ jobId: z.string().optional() }))
  .handler(async ({ data, context }) => {
    if (!isOwner(context.user)) {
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
    if (job.engine !== "test") {
      return {
        job,
        message:
          "The test worker only advances jobs created with engine=test. Production AI jobs belong to the local Windows machine.",
      };
    }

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
      // The test worker produces a clearly labelled simulated proposal so the review flow
      // can be exercised end to end without the real engine.
      const { recordProposal } = await import("@/lib/review/proposals.server");
      await recordProposal({
        service: base44,
        project,
        edl,
        source: "test_worker",
        simulated: true,
      }).catch(() => null);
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

// Cloud AI processing is removed from this app. Customer AI jobs are claimed, analysed,
// planned and rendered only by the owner's Windows machine through the worker API.

async function readWorker(service) {
  try {
    const page = await service.entities.Worker.list({ sort: "-last_seen_at", limit: 1 });
    return asItems(page)[0] ?? null;
  } catch {
    return null;
  }
}

// What a customer may see about the processing machine: is it there, and is it paused.
function workerSummary(worker) {
  if (!worker) return null;
  const lastSeen = worker.last_seen_at ? new Date(worker.last_seen_at).getTime() : 0;
  return {
    online: Date.now() - lastSeen < 90 * 1000,
    paused: worker.paused === true,
    status: worker.paused ? "paused" : worker.status ?? "offline",
    model_status: worker.model_status ?? "unknown",
    last_seen_at: worker.last_seen_at ?? null,
    name: worker.name ?? "Windows worker",
  };
}

export const getProcessingOverview = createServerFn({ method: "GET" })
  .middleware([requireUser, requireOwner])
  .handler(async ({ context }) => {
    if (!isOwner(context.user)) {
      throw new Error("Only the workspace operator can open the processing dashboard.");
    }
    const service = context.getBase44().asServiceRole;
    const [workersPage, jobsPage, logsPage, projectsPage] = await Promise.all([
      service.entities.Worker.list({ sort: "-last_seen_at", limit: 3 }),
      service.entities.RenderJob.list({ sort: "-created_date", limit: 40 }),
      service.entities.WorkerLog.list({ sort: "-created_date", limit: 60 }),
      service.entities.Project.list({ sort: "-updated_date", limit: 100 }),
    ]);
    const worker = asItems(workersPage)[0] ?? null;
    const jobs = asItems(jobsPage);
    // Opening the dashboard finishes any attempt whose reconciliation was interrupted, so a crash
    // cannot leave a credit held without anyone noticing. Idempotent: a second pass finds nothing.
    const { recoverAttempts } = await import("@/lib/engine/recovery.server");
    const { readSettings: readCommerceSettings } = await import("@/lib/commerce/ledger.server");
    const recovery = await recoverAttempts({
      service,
      settings: await readCommerceSettings(service),
      limit: 10,
      actorEmail: context.user.email,
    }).catch(() => null);
    return {
      worker,
      recovery,
      summary: workerSummary(worker),
      setup: {
        token: Boolean(secrets.get("WORKER_TOKEN")),
        pin: Boolean(secrets.get("WORKER_ID")),
      },
      diagnostics: jobs.filter((job) => job.kind === "diagnostic").slice(0, 6),
      queue: jobs.filter((job) => ACTIVE_STATUSES.includes(job.status)),
      recent: jobs.filter((job) => ["completed", "failed", "cancelled"].includes(job.status)).slice(0, 12),
      logs: asItems(logsPage),
      projectNames: Object.fromEntries(asItems(projectsPage).map((project) => [project.id, project.name])),
    };
  });

export const setWorkerPaused = createServerFn({ method: "POST" })
  .middleware([requireUser, requireOwner])
  .validator(z.object({ paused: z.boolean() }))
  .handler(async ({ data, context }) => {
    if (!isOwner(context.user)) {
      throw new Error("Only the workspace operator can change processing.");
    }
    const service = context.getBase44().asServiceRole;
    const workers = asItems(await service.entities.Worker.list({ sort: "-last_seen_at", limit: 1 }));
    const worker = workers[0];
    if (!worker) throw new Error("The processing machine has not contacted the backend yet.");
    return service.entities.Worker.update(worker.id, {
      paused: data.paused,
      status: data.paused ? "paused" : worker.status === "paused" ? "idle" : worker.status,
    });
  });

export const retryJob = createServerFn({ method: "POST" })
  .middleware([requireUser, requireOwner])
  .validator(z.object({ jobId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    if (!isOwner(context.user)) {
      throw new Error("Only the workspace operator can retry jobs.");
    }
    const service = context.getBase44().asServiceRole;
    const job = await service.entities.RenderJob.get(data.jobId);
    if (!["failed", "cancelled"].includes(job.status)) {
      throw new Error("Only failed or cancelled jobs can be requeued.");
    }
    await service.entities.Project.update(job.project_id, { status: "draft" }).catch(() => {});
    return service.entities.RenderJob.update(job.id, {
      status: "queued",
      stage: "queued",
      progress: 0,
      attempts: 0,
      claimed_at: null,
      worker_id: "",
      error: "",
      cleaned_at: null,
      message: "Requeued by the operator.",
    });
  });

export const saveWorkerConfig = createServerFn({ method: "POST" })
  .middleware([requireUser, requireOwner])
  .validator(
    z.object({
      modelEndpoint: z.string().max(240).optional(),
      modelId: z.string().max(120).optional(),
      contextLength: z.number().int().min(512).max(200000).optional(),
      timeoutSeconds: z.number().int().min(10).max(3600).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    if (!isOwner(context.user)) {
      throw new Error("Only the workspace operator can configure processing.");
    }
    const service = context.getBase44().asServiceRole;
    const workers = asItems(await service.entities.Worker.list({ sort: "-last_seen_at", limit: 1 }));
    const worker = workers[0];
    if (!worker) throw new Error("The processing machine has not contacted the backend yet.");
    const config = {
      ...(worker.config ?? {}),
      ...(data.modelEndpoint !== undefined ? { model_endpoint: data.modelEndpoint } : {}),
      ...(data.modelId !== undefined ? { model_id: data.modelId } : {}),
      ...(data.contextLength !== undefined ? { context_length: data.contextLength } : {}),
      ...(data.timeoutSeconds !== undefined ? { timeout_seconds: data.timeoutSeconds } : {}),
    };
    return service.entities.Worker.update(worker.id, { config });
  });