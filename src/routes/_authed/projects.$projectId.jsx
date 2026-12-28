import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  ArrowLeft,
  Copy,
  Download,
  Film,
  Loader2,
  Music,
  Play,
  Sparkles,
  Trash2,
} from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import StatusBadge from "@/components/StatusBadge";
import MediaUploader from "@/components/project/MediaUploader";
import JobTimeline from "@/components/project/JobTimeline";
import VersionList from "@/components/project/VersionList";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  deleteMedia,
  deleteProject,
  getProjectWorkspace,
  queueRenderJob,
} from "@/lib/server-fns";
import { resolveMediaUrl } from "@/lib/storage/media-storage";
import { formatDuration, useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authed/projects/$projectId")({
  head: () => ({ meta: [{ title: "Project — Samara Studio" }] }),
  component: ProjectPage,
});

const ACTIVE = ["queued", "downloading", "analysing", "rendering", "uploading", "cleaning"];

function ProjectPage() {
  const { projectId } = Route.useParams();
  const { t, lang, formatTimecode } = useI18n();
  const navigate = useNavigate();
  const load = useServerFn(getProjectWorkspace);
  const queue = useServerFn(queueRenderJob);
  const removeMedia = useServerFn(deleteMedia);
  const removeProject = useServerFn(deleteProject);

  const [workspace, setWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const [brief, setBrief] = useState("");
  const [previewUrl, setPreviewUrl] = useState(null);
  const [busy, setBusy] = useState("");

  const reload = useCallback(() => setTick((value) => value + 1), []);

  useEffect(() => {
    let cancelled = false;
    load({ data: { projectId } })
      .then((data) => {
        if (cancelled) return;
        setWorkspace(data);
        setBrief(data?.project?.ai_brief ?? "");
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, tick, load]);

  const project = workspace?.project;
  const jobs = workspace?.jobs ?? [];
  const hasActiveJob = jobs.some((job) => ACTIVE.includes(job.status));

  useEffect(() => {
    if (!hasActiveJob) return undefined;
    const timer = setInterval(reload, 5000);
    return () => clearInterval(timer);
  }, [hasActiveJob, reload]);

  useEffect(() => {
    let cancelled = false;
    if (!project?.preview_uri) {
      setPreviewUrl(null);
      return undefined;
    }
    resolveMediaUrl(project.preview_uri)
      .then((url) => {
        if (!cancelled) setPreviewUrl(url);
      })
      .catch(() => {
        if (!cancelled) setPreviewUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [project?.preview_uri]);

  const startAi = async () => {
    setBusy("ai");
    try {
      // Queued only. The job runs when the local Windows machine claims it.
      await queue({ data: { projectId, kind: "ai_edit", brief } });
      toast.success(t("project.detail.aiQueued"));
      reload();
    } catch (error) {
      toast.error(error?.message || t("toast.jobFailed"));
      reload();
    } finally {
      setBusy("");
    }
  };

  const startRender = async () => {
    setBusy("render");
    try {
      await queue({ data: { projectId, kind: "final_render" } });
      toast.success(t("toast.jobQueued"));
      reload();
    } catch (error) {
      toast.error(error?.message || t("toast.jobFailed"));
    } finally {
      setBusy("");
    }
  };

  const handleDeleteMedia = async (mediaId) => {
    try {
      await removeMedia({ data: { mediaId } });
      reload();
    } catch (error) {
      toast.error(error?.message || t("toast.mediaFailed"));
    }
  };

  const handleDeleteProject = async () => {
    if (!window.confirm(t("project.detail.deleteConfirm"))) return;
    try {
      await removeProject({ data: { projectId } });
      toast.success(t("toast.projectDeleted"));
      navigate({ to: "/" });
    } catch (error) {
      toast.error(error?.message || t("toast.saveFailed"));
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/projects/${projectId}`);
      toast.success(t("toast.copied"));
    } catch {
      /* clipboard unavailable */
    }
  };

  if (loading) {
    return (
      <AppShell active="/">
        <div className="grid place-items-center py-24">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      </AppShell>
    );
  }

  if (!project) {
    return (
      <AppShell active="/">
        <div className="py-20 text-center">
          <p className="text-[14px] font-medium">{t("project.detail.missing")}</p>
          <p className="mt-1 text-[12px] text-muted-foreground">{t("project.detail.missingBody")}</p>
          <Link to="/" className="mt-4 inline-block text-[12px] text-primary hover:underline">
            {t("common.back")}
          </Link>
        </div>
      </AppShell>
    );
  }

  const media = workspace?.media ?? [];
  const worker = workspace?.worker;
  const workerOnline =
    worker?.online === true ||
    (worker?.last_seen_at ? Date.now() - new Date(worker.last_seen_at).getTime() < 90 * 1000 : false);

  return (
    <AppShell active="/">
      <div className="rise">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <Link to="/" className="mb-2 inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground">
              <ArrowLeft className="h-3 w-3" /> {t("nav.projects")}
            </Link>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[22px] font-semibold tracking-[-0.01em]">{project.name}</h1>
              <StatusBadge status={project.status} />
              <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-muted-foreground mono-num">
                {project.aspect_ratio}
              </span>
              <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                {project.mode === "ai" ? t("dashboard.filters.ai") : t("dashboard.filters.manual")}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {t("project.detail.duration")}:{" "}
              <span className="mono-num">
                {formatTimecode(project.duration_frames ?? 0, project.fps ?? 30)}
              </span>
              {project.last_saved_at
                ? ` · ${t("project.detail.lastSaved")} ${new Date(project.last_saved_at).toLocaleString(
                    lang === "ru" ? "ru-RU" : "en-GB",
                    { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" },
                  )}`
                : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button asChild size="sm" className="gap-1.5">
              <Link to="/editor/$projectId" params={{ projectId }}>
                <Film className="h-3.5 w-3.5" /> {t("project.detail.editTimeline")}
              </Link>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              className="gap-1.5"
              onClick={startRender}
              disabled={busy === "render" || hasActiveJob}
            >
              {busy === "render" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              {hasActiveJob ? t("project.detail.renderQueued") : t("project.detail.render")}
            </Button>
            <button
              type="button"
              onClick={copyLink}
              title={t("common.copyLink")}
              className="rounded p-1.5 text-muted-foreground hover:bg-white/5 hover:text-foreground"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="mt-7 grid gap-7 lg:grid-cols-[1fr_320px]">
          <div className="space-y-7">
            <section>
              <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                {t("project.detail.media")}
              </h2>
              <MediaUploader projectId={projectId} onUploaded={reload} />
              {!media.length ? (
                <p className="mt-2 text-[11px] text-muted-foreground">{t("project.detail.noMedia")}</p>
              ) : (
                <ul className="mt-3 space-y-1.5">
                  {media.map((asset) => {
                    const Icon = asset.kind === "audio" ? Music : Film;
                    return (
                      <li key={asset.id} className="flex items-center gap-2 rounded border hairline bg-white/[0.02] px-2 py-1.5">
                        <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" strokeWidth={1.5} />
                        <span className="min-w-0 flex-1 truncate text-[11.5px]">{asset.name}</span>
                        <span className="shrink-0 text-[10px] text-muted-foreground mono-num">
                          {formatDuration(asset.duration_seconds, lang)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteMedia(asset.id)}
                          className="shrink-0 rounded p-1 text-muted-foreground hover:bg-white/5 hover:text-red-300"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section>
              <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                {t("project.detail.aiPrefs")}
              </h2>
              <Textarea
                value={brief}
                onChange={(event) => setBrief(event.target.value)}
                placeholder={t("project.detail.aiBriefPlaceholder")}
                className="min-h-[86px] bg-white/[0.03] text-[12.5px]"
              />
              <div className="mt-1.5 flex items-center justify-between gap-3">
                <p className="text-[10.5px] leading-relaxed text-muted-foreground">
                  {t("project.detail.aiBriefHint")}
                </p>
                <Button
                  size="sm"
                  className="shrink-0 gap-1.5"
                  onClick={startAi}
                  disabled={busy === "ai" || hasActiveJob || !media.length}
                >
                  {busy === "ai" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  {hasActiveJob ? t("project.detail.aiRunning") : t("project.detail.startAi")}
                </Button>
              </div>
              {hasActiveJob ? (
                <p className="mt-1 text-[10.5px] text-amber-200/80">
                  {workerOnline ? t("project.detail.aiRunning") : t("project.detail.waitingMachine")}
                </p>
              ) : null}
              {!media.length ? (
                <p className="mt-1 text-[10.5px] text-primary/80">{t("project.detail.aiNoMedia")}</p>
              ) : null}
            </section>

            <section>
              <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                {t("project.detail.preview")}
              </h2>
              {previewUrl ? (
                <div className="overflow-hidden rounded-lg border hairline bg-black">
                  <video src={previewUrl} controls className="max-h-[420px] w-full" />
                  <div className="flex items-center justify-between gap-2 border-t hairline px-3 py-2">
                    <span className="text-[10.5px] text-muted-foreground">
                      {project.preview_is_simulated ? t("project.detail.preview.testWorker") : t("project.detail.preview")}
                    </span>
                    <a
                      href={previewUrl}
                      download
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1 text-[10.5px] text-primary hover:underline"
                    >
                      <Download className="h-3 w-3" /> {t("project.detail.download")}
                    </a>
                  </div>
                </div>
              ) : (
                <div className="grid place-items-center rounded-lg border border-dashed hairline py-10">
                  <p className="text-[11.5px] text-muted-foreground">{t("project.detail.preview.empty")}</p>
                </div>
              )}
            </section>

            {project.unsupported?.length ? (
              <section className="rounded-lg border border-primary/20 bg-primary/[0.05] p-3">
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary/90">
                  {t("project.detail.unsupported")}
                </h2>
                <p className="mt-1 text-[10.5px] text-muted-foreground">{t("project.detail.unsupportedBody")}</p>
                <ul className="mt-1.5 space-y-0.5">
                  {project.unsupported.map((note, index) => (
                    <li key={index} className="text-[10.5px] leading-relaxed text-foreground/70">
                      · {note}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>

          <aside className="space-y-5">
            {project.processing_provider ? (
              <div className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-3">
                <h2 className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  {t("project.detail.provenance")}
                </h2>
                <p className="text-[10.5px] leading-relaxed text-muted-foreground">
                  {t("project.detail.processedBy")}
                </p>
                {workspace?.isAdmin ? (
                  <div className="mt-2 space-y-0.5 text-[10.5px] text-muted-foreground">
                    <p>
                      {t("project.detail.provider")}: <span className="text-foreground/80">{project.processing_provider}</span>
                    </p>
                    <p>
                      {t("project.detail.worker")}: <span className="text-foreground/80">{project.processing_worker_id || "—"}</span>
                    </p>
                    <p>
                      {t("project.detail.model")}: <span className="text-foreground/80">{project.processing_model_id || "—"}</span>
                    </p>
                    <p>
                      {t("project.detail.processedAt")}:{" "}
                      <span className="text-foreground/80 mono-num">
                        {project.processing_completed_at
                          ? new Date(project.processing_completed_at).toLocaleString(
                              lang === "ru" ? "ru-RU" : "en-GB",
                              { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" },
                            )
                          : "—"}
                      </span>
                    </p>
                  </div>
                ) : null}
              </div>
            ) : null}

            <div className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-3">
              <h2 className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                {t("project.detail.jobs")}
              </h2>
              <JobTimeline jobs={jobs} isAdmin={workspace?.isAdmin} onChanged={reload} />
            </div>

            <div className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-3">
              <h2 className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                {t("project.detail.versions")}
              </h2>
              <VersionList versions={workspace?.versions ?? []} onRestored={reload} />
            </div>

            <button
              type="button"
              onClick={handleDeleteProject}
              className="flex w-full items-center justify-center gap-1.5 rounded-md border border-red-500/25 px-3 py-2 text-[11px] text-red-300/90 hover:bg-red-500/10"
            >
              <Trash2 className="h-3 w-3" /> {t("project.detail.delete")}
            </button>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}