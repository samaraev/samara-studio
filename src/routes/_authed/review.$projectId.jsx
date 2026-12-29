import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowLeft, Bell, Loader2 } from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import StatusBadge from "@/components/StatusBadge";
import ReviewStageBar from "@/components/review/ReviewStageBar";
import ProposalPreview from "@/components/review/ProposalPreview";
import HookPanel from "@/components/review/HookPanel";
import StructurePanel from "@/components/review/StructurePanel";
import CaptionsPanel from "@/components/review/CaptionsPanel";
import RevisionPanel from "@/components/review/RevisionPanel";
import ApprovalPanel from "@/components/review/ApprovalPanel";
import ProposalHistory from "@/components/review/ProposalHistory";
import NoProposal from "@/components/review/NoProposal";
import { Button } from "@/components/ui/button";
import { approveProposal, getProjectReview, markNotificationsRead, requestRevision } from "@/lib/review-fns";
import { queueRenderJob } from "@/lib/server-fns";
import { recordDeliveryDownload } from "@/lib/storage-fns";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authed/review/$projectId")({
  head: () => ({ meta: [{ title: "Edit review — Samara Studio" }] }),
  component: ReviewPage,
});

const ACTIVE = ["queued", "downloading", "analysing", "rendering", "uploading", "cleaning"];

function ReviewPage() {
  const { projectId } = Route.useParams();
  const { t, lang } = useI18n();
  const load = useServerFn(getProjectReview);
  const revise = useServerFn(requestRevision);
  const approve = useServerFn(approveProposal);
  const queue = useServerFn(queueRenderJob);
  const noteDownload = useServerFn(recordDeliveryDownload);
  const readAll = useServerFn(markNotificationsRead);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [prefill, setPrefill] = useState(null);
  const [tick, setTick] = useState(0);

  const reload = useCallback(() => setTick((value) => value + 1), []);

  useEffect(() => {
    let cancelled = false;
    load({ data: { projectId } })
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, tick, load]);

  const hasActiveJob = (data?.jobs ?? []).some((job) => ACTIVE.includes(job.status));
  useEffect(() => {
    if (!hasActiveJob) return undefined;
    const timer = setInterval(reload, 6000);
    return () => clearInterval(timer);
  }, [hasActiveJob, reload]);

  const askPrefill = (kind, targetId, text = "") =>
    setPrefill({ key: `${kind}-${targetId}-${Date.now()}`, kind, targetId, text });

  const submitRevision = async ({ kind, text, targetId }) => {
    if (!data?.latest) return false;
    setBusy("revision");
    try {
      const result = await revise({
        data: { projectId, proposalId: data.latest.id, kind, text, targetId },
      });
      toast.success(result?.duplicate ? t("review.revisions.duplicate") : t("review.revisions.sent"));
      reload();
      return true;
    } catch (error) {
      toast.error(error?.message || t("toast.saveFailed"));
      return false;
    } finally {
      setBusy("");
    }
  };

  const approveCurrent = async () => {
    if (!data?.latest) return;
    setBusy("approve");
    try {
      await approve({ data: { projectId, proposalId: data.latest.id } });
      toast.success(t("review.approve.already"));
      reload();
    } catch (error) {
      toast.error(error?.message || t("review.approve.obsolete"));
      reload();
    } finally {
      setBusy("");
    }
  };

  const renderFinal = async () => {
    setBusy("render");
    try {
      await queue({ data: { projectId, kind: "final_render" } });
      toast.success(t("review.render.queued"));
      reload();
    } catch (error) {
      toast.error(error?.message || t("toast.jobFailed"));
      reload();
    } finally {
      setBusy("");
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

  if (!data?.project) {
    return (
      <AppShell active="/">
        <div className="py-20 text-center">
          <p className="text-[14px] font-medium">{t("project.detail.missing")}</p>
          <Link to="/dashboard" className="mt-3 inline-block text-[12px] text-primary hover:underline">
            {t("common.back")}
          </Link>
        </div>
      </AppShell>
    );
  }

  const { project, latest, proposals, revisions, notifications, previewUrl, approval } = data;
  const simulated = project.preview_is_simulated === true || latest?.simulated === true;
  const unread = notifications.filter((item) => item.status === "unread").length;

  return (
    <AppShell active="/">
      <div className="rise">
        <Link
          to="/projects/$projectId"
          params={{ projectId }}
          className="mb-2 inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3 w-3" /> {t("review.back")}
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[22px] font-semibold tracking-[-0.01em]">{t("review.title")}</h1>
              {latest ? (
                <StatusBadge status={latest.status} label={t(`review.status.${latest.status}`)} />
              ) : null}
              {latest ? (
                <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-muted-foreground mono-num">
                  {t("review.version", { n: latest.version })}
                </span>
              ) : null}
            </div>
            <p className="mt-1 truncate text-[12px] text-muted-foreground">{project.name}</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">{t("review.subtitle")}</p>
          </div>
          {latest ? (
            <span className="text-[10.5px] text-muted-foreground">
              {t(`review.source.${latest.source}`)}
            </span>
          ) : null}
        </div>

        <div className="mt-4">
          <ReviewStageBar stage={data.stage} t={t} />
        </div>

        {latest?.simulated ? (
          <p className="mt-2 rounded border border-amber-400/25 bg-amber-400/[0.07] px-2.5 py-1.5 text-[10.5px] leading-relaxed text-amber-200/90">
            {t("review.simulated")}
          </p>
        ) : null}

        {!latest ? (
          <div className="mt-5">
            <NoProposal projectId={projectId} t={t} />
          </div>
        ) : (
          <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="space-y-4">
              <ProposalPreview
                project={project}
                previewUrl={previewUrl}
                simulated={simulated}
                stats={latest.stats}
                t={t}
                onDownload={() => noteDownload({ data: { projectId } }).catch(() => {})}
              />
              <HookPanel
                proposal={latest}
                t={t}
                onRequestHook={(option) =>
                  askPrefill("hook", option?.id ?? latest.hook?.segment_id ?? "", option?.text ?? "")
                }
              />
              <StructurePanel
                proposal={latest}
                t={t}
                onRestore={(section) =>
                  askPrefill("restore", section.id, `${section.source_label || "Section"} ${section.start}-${section.end}`)
                }
              />
              <CaptionsPanel
                proposal={latest}
                t={t}
                onCorrect={(caption) => askPrefill("captions", caption.id, caption.text)}
              />
            </div>

            <aside className="space-y-4">
              <ApprovalPanel
                proposal={latest}
                approval={approval}
                previewUrl={previewUrl}
                busy={busy}
                hasActiveJob={hasActiveJob}
                t={t}
                onApprove={approveCurrent}
                onRender={renderFinal}
                onDownload={() => noteDownload({ data: { projectId } }).catch(() => {})}
              />
              <RevisionPanel
                proposal={latest}
                revisions={revisions}
                prefill={prefill}
                onClearPrefill={() => setPrefill(null)}
                onSubmit={submitRevision}
                busy={busy}
                t={t}
              />
              <ProposalHistory proposals={proposals} latestId={latest.id} t={t} lang={lang} />
              <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Bell className="h-3.5 w-3.5 text-muted-foreground" />
                    <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                      {t("review.notifications.title")}
                    </h2>
                  </div>
                  {unread ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-[10px]"
                      onClick={async () => {
                        await readAll().catch(() => null);
                        reload();
                      }}
                    >
                      {t("review.notifications.markRead")}
                    </Button>
                  ) : null}
                </div>
                {notifications.length ? (
                  <ul className="space-y-1.5">
                    {notifications.slice(0, 5).map((item) => (
                      <li key={item.id} className="rounded border hairline bg-white/[0.02] px-2 py-1.5">
                        <p className="text-[11px] font-medium">{item.title}</p>
                        <p className="mt-0.5 text-[10px] leading-relaxed text-muted-foreground">{item.body}</p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[10.5px] text-muted-foreground">{t("review.notifications.empty")}</p>
                )}
              </section>
            </aside>
          </div>
        )}
      </div>
    </AppShell>
  );
}