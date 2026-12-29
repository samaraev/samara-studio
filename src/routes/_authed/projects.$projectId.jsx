import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  ArrowLeft,
  Download,
  FileText,
  Film,
  Loader2,
  Music,
  RefreshCw,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import StatusBadge from "@/components/StatusBadge";
import MediaUploader from "@/components/project/MediaUploader";
import JobTimeline from "@/components/project/JobTimeline";
import VersionList from "@/components/project/VersionList";
import ProgressStages from "@/components/project/ProgressStages";
import SettingsSummary from "@/components/create/SettingsSummary";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { deleteMedia, deleteProject, getProjectWorkspace, queueRenderJob } from "@/lib/server-fns";
import { recordDeliveryDownload, signProjectOutput } from "@/lib/storage-fns";
import { formatBytes } from "@/lib/storage/limits";
import { retentionFor } from "@/lib/storage/retention";
import { presetById } from "@/lib/edit/presets";
import { formatDuration, useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authed/projects/$projectId")({
  head: () => ({ meta: [{ title: "Your video — Samara Studio" }] }),
  component: VideoPage,
});

const ACTIVE = ["queued", "downloading", "analysing", "rendering", "uploading", "cleaning"];

function VideoPage() {
  const { projectId } = Route.useParams();
  const { t, lang, formatTimecode } = useI18n();
  const navigate = useNavigate();
  const load = useServerFn(getProjectWorkspace);
  const queue = useServerFn(queueRenderJob);
  const removeMedia = useServerFn(deleteMedia);
  const removeProject = useServerFn(deleteProject);
  const signOutput = useServerFn(signProjectOutput);
  const noteDownload = useServerFn(recordDeliveryDownload);

  const [workspace, setWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const [adjustment, setAdjustment] = useState("");
  const [showAdjust, setShowAdjust] = useState(false);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [busy, setBusy] = useState("");

  const reload = useCallback(() => setTick((value) => value + 1), []);

  useEffect(() => {
    let cancelled = false;
    load({ data: { projectId } })
      .then((data) => {
        if (cancelled) return;
        setWorkspace(data);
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
  const activeJob = jobs.find((job) => ACTIVE.includes(job.status));
  const hasActiveJob = Boolean(activeJob);
  const latestJob = jobs[0];
  // The settings this run was started with. Read from the job's frozen snapshot, so changing a
  // preference later never rewrites history.
  const latestEditJob = jobs.find((job) => job.kind === "ai_edit") ?? null;
  const runSettings = latestEditJob?.settings_snapshot?.settings ?? project?.edit_settings ?? null;
  const runPreset = latestEditJob?.settings_snapshot?.preset ?? project?.preset ?? "social";
  const transcriptJob = jobs.find((job) => job.result_transcript);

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
    signOutput({ data: { projectId } })
      .then((result) => {
        if (!cancelled) setPreviewUrl(result?.url ?? null);
      })
      .catch(() => {
        if (!cancelled) setPreviewUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [project?.preview_uri, projectId, signOutput]);

  const runJob = async (kind, brief, label) => {
    setBusy(label);
    try {
      await queue({ data: { projectId, kind, brief } });
      toast.success(t("project.detail.aiQueued"));
      reload();
    } catch (error) {
      toast.error(error?.message || t("toast.jobFailed"));
      reload();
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
          <Link to="/dashboard" className="mt-4 inline-block text-[12px] text-primary hover:underline">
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
  const preset = project.preset ? presetById(project.preset) : null;
  const hasOutput = Boolean(project.preview_uri);
  const retention = retentionFor({
    previewUri: project.preview_uri,
    jobStatus: latestJob?.status,
    deliveredAt: latestJob?.completed_at || project.processing_completed_at || project.updated_date,
    lastDownloadedAt: project.last_downloaded_at,
  });

  return (
    <AppShell active="/">
      <div className="rise">
        <Link to="/dashboard" className="mb-2 inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3 w-3" /> {t("nav.videos")}
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[22px] font-semibold tracking-[-0.01em]">{project.name}</h1>
              <StatusBadge status={project.status} />
              <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-muted-foreground mono-num">
                {project.aspect_ratio}
              </span>
              {preset ? (
                <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                  {t(preset.labelKey)}
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {t("project.detail.duration")}:{" "}
              <span className="mono-num">{formatTimecode(project.duration_frames ?? 0, project.fps ?? 30)}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild size="sm" className="gap-1.5">
              <Link to="/review/$projectId" params={{ projectId }}>
                <Sparkles className="h-3.5 w-3.5" /> {t("review.title")}
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline" className="gap-1.5">
              <Link to="/editor/$projectId" params={{ projectId }}>
                <Film className="h-3.5 w-3.5" /> {t("delivery.advanced")}
              </Link>
            </Button>
            {hasOutput ? (
              <Button
                size="sm"
                variant="secondary"
                className="gap-1.5"
                onClick={() => runJob("ai_edit", project.ai_brief ?? "", "regen")}
                disabled={busy === "regen" || hasActiveJob}
              >
                {busy === "regen" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                {t("delivery.regenerate")}
              </Button>
            ) : (
              <Button
                size="sm"
                className="gap-1.5"
                onClick={() => runJob("ai_edit", project.ai_brief ?? "", "create")}
                disabled={busy === "create" || hasActiveJob || !media.length}
              >
                {busy === "create" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                {t("delivery.createVideo")}
              </Button>
            )}
          </div>
        </div>

        <div className="mt-7 grid gap-7 lg:grid-cols-[1fr_320px]">
          <div className="space-y-6">
            <section>
              {previewUrl ? (
                <div className="overflow-hidden rounded-lg border hairline bg-black">
                  <video src={previewUrl} controls className="max-h-[460px] w-full" />
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t hairline px-3 py-2">
                    <span className="text-[10.5px] text-muted-foreground">
                      {project.preview_is_simulated ? t("project.detail.preview.testWorker") : t("delivery.ready")}
                      {latestJob?.result_size_bytes ? ` · ${formatBytes(latestJob.result_size_bytes)}` : ""}
                    </span>
                    <a
                      href={previewUrl}
                      download
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => noteDownload({ data: { projectId } }).catch(() => {})}
                      className="flex items-center gap-1 text-[11px] text-primary hover:underline"
                    >
                      <Download className="h-3 w-3" /> {t("delivery.download")}
                    </a>
                  </div>
                </div>
              ) : activeJob ? (
                <div className="grid place-items-center rounded-lg border border-dashed hairline py-12 text-center">
                  <div>
                    <Loader2 className="mx-auto h-5 w-5 animate-spin text-primary" />
                    <p className="mt-2 text-[12px] font-medium">{t("delivery.working")}</p>
                    <p className="mt-1 max-w-xs text-[11px] leading-relaxed text-muted-foreground">
                      {t("delivery.workingBody")}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid place-items-center rounded-lg border border-dashed hairline py-12 text-center">
                  <div>
                    <Sparkles className="mx-auto h-5 w-5 text-primary" />
                    <p className="mt-2 text-[12px] font-medium">{t("delivery.empty")}</p>
                    <p className="mt-1 max-w-sm text-[11px] leading-relaxed text-muted-foreground">
                      {t("delivery.emptyBody")}
                    </p>
                  </div>
                </div>
              )}
              {retention.deleteAfter ? (
                <p className="mt-1.5 text-[10px] text-muted-foreground">
                  {t("delivery.retention", {
                    date: new Date(retention.deleteAfter).toLocaleDateString(lang === "ru" ? "ru-RU" : "en-GB", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    }),
                  })}
                </p>
              ) : null}
            </section>

            {activeJob ? <ProgressStages job={activeJob} workerOnline={workerOnline} /> : null}

            <section className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={() => setShowAdjust((value) => !value)}
                disabled={!hasOutput}
              >
                <Wand2 className="h-3.5 w-3.5" /> {t("delivery.adjust")}
              </Button>
              {transcriptJob ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5"
                  onClick={() => {
                    const blob = new Blob([transcriptJob.result_transcript], { type: "text/plain" });
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement("a");
                    link.href = url;
                    link.download = `${project.name}-transcript.txt`;
                    link.click();
                    URL.revokeObjectURL(url);
                  }}
                >
                  <FileText className="h-3.5 w-3.5" /> {t("delivery.transcript")}
                </Button>
              ) : null}
            </section>

            {showAdjust ? (
              <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-3">
                <p className="text-[11px] font-medium">{t("delivery.adjustTitle")}</p>
                <Textarea
                  value={adjustment}
                  onChange={(event) => setAdjustment(event.target.value)}
                  placeholder={t("delivery.adjustPlaceholder")}
                  className="mt-1.5 min-h-[72px] bg-white/[0.03] text-[12px]"
                />
                <Button
                  size="sm"
                  className="mt-2 gap-1.5"
                  disabled={!adjustment.trim() || hasActiveJob || busy === "adjust"}
                  onClick={() =>
                    runJob("ai_edit", `${project.ai_brief ?? ""}\nAdjustment: ${adjustment}`.trim(), "adjust")
                  }
                >
                  {busy === "adjust" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  {t("delivery.applyAdjust")}
                </Button>
              </section>
            ) : null}

            <section>
              <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                {t("project.detail.media")}
              </h2>
              <MediaUploader projectId={projectId} onUploaded={reload} />
              {media.length ? (
                <ul className="mt-3 space-y-1.5">
                  {media.map((asset) => {
                    const Icon = asset.kind === "audio" ? Music : Film;
                    return (
                      <li
                        key={asset.id}
                        className="flex items-center gap-2 rounded border hairline bg-white/[0.02] px-2 py-1.5"
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" strokeWidth={1.5} />
                        <span className="min-w-0 flex-1 truncate text-[11.5px]">{asset.name}</span>
                        {asset.size_bytes ? (
                          <span className="shrink-0 text-[10px] text-muted-foreground mono-num">
                            {formatBytes(asset.size_bytes)}
                          </span>
                        ) : null}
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
              ) : (
                <p className="mt-2 text-[11px] text-muted-foreground">{t("project.detail.noMedia")}</p>
              )}
            </section>

            {project.unsupported?.length ? (
              <section className="rounded-lg border border-primary/20 bg-primary/[0.05] p-3">
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary/90">
                  {t("project.detail.unsupported")}
                </h2>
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
            {runSettings ? (
              <div className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-3">
                <SettingsSummary
                  presetId={runPreset}
                  settings={runSettings}
                  title={latestEditJob?.settings_snapshot ? t("flow.processing.settings") : t("flow.settings.title")}
                />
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
                      {t("project.detail.worker")}:{" "}
                      <span className="text-foreground/80">{project.processing_worker_id || "—"}</span>
                    </p>
                    <p>
                      {t("project.detail.model")}:{" "}
                      <span className="text-foreground/80">{project.processing_model_id || "—"}</span>
                    </p>
                  </div>
                ) : null}
              </div>
            ) : null}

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