import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { requireOperatorRoute } from "@/lib/adminGuard";
import { toast } from "sonner";
import { Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import WorkerPanel from "@/components/processing/WorkerPanel";
import QueuePanel from "@/components/processing/QueuePanel";
import LogsPanel from "@/components/processing/LogsPanel";
import ModelSettings from "@/components/processing/ModelSettings";
import DiagnosticPanel from "@/components/processing/DiagnosticPanel";
import RecoveryPanel from "@/components/processing/RecoveryPanel";
import { Button } from "@/components/ui/button";
import {
  cancelRenderJob,
  getProcessingOverview,
  retryJob,
  saveWorkerConfig,
  setWorkerPaused,
} from "@/lib/server-fns";
import { runEngineRecovery } from "@/lib/engine-recovery-fns";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authed/processing")({
  beforeLoad: requireOperatorRoute,
  head: () => ({ meta: [{ title: "Processing — Samara Studio" }] }),
  component: ProcessingPage,
});

function ProcessingPage() {
  const { t } = useI18n();
  const load = useServerFn(getProcessingOverview);
  const pause = useServerFn(setWorkerPaused);
  const requeue = useServerFn(retryJob);
  const cancel = useServerFn(cancelRenderJob);
  const saveConfig = useServerFn(saveWorkerConfig);
  const runRecovery = useServerFn(runEngineRecovery);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [tick, setTick] = useState(0);

  const reload = useCallback(() => setTick((value) => value + 1), []);

  useEffect(() => {
    let cancelled = false;
    load()
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setError("");
        setLoading(false);
      })
      .catch((failure) => {
        if (cancelled) return;
        setError(failure?.message || "Only the workspace operator can open this page.");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tick, load]);

  useEffect(() => {
    const timer = setInterval(reload, 5000);
    return () => clearInterval(timer);
  }, [reload]);

  const togglePause = async (paused) => {
    setBusy("pause");
    try {
      await pause({ data: { paused } });
      toast.success(paused ? t("processing.paused") : t("processing.resume"));
      reload();
    } catch (failure) {
      toast.error(failure?.message || t("toast.jobFailed"));
    } finally {
      setBusy("");
    }
  };

  const handleRetry = async (job) => {
    setBusy(job.id);
    try {
      await requeue({ data: { jobId: job.id } });
      toast.success(t("processing.retry"));
      reload();
    } catch (failure) {
      toast.error(failure?.message || t("toast.jobFailed"));
    } finally {
      setBusy("");
    }
  };

  const handleCancel = async (job) => {
    setBusy(job.id);
    try {
      await cancel({ data: { jobId: job.id } });
      reload();
    } catch (failure) {
      toast.error(failure?.message || t("toast.jobFailed"));
    } finally {
      setBusy("");
    }
  };

  const handleSave = async (config) => {
    setBusy("config");
    try {
      await saveConfig({ data: config });
      toast.success(t("processing.saved"));
      reload();
    } catch (failure) {
      toast.error(failure?.message || t("toast.saveFailed"));
    } finally {
      setBusy("");
    }
  };

  const handleRecovery = async () => {
    setBusy("recovery");
    try {
      const result = await runRecovery({ data: { limit: 25 } });
      toast.success(`${t("processing.recoveryChecked")}: ${result?.counts?.checked ?? 0}`);
      reload();
    } catch (failure) {
      toast.error(failure?.message || t("toast.jobFailed"));
    } finally {
      setBusy("");
    }
  };

  const worker = data?.worker ?? null;
  const queue = data?.queue ?? [];  const recent = data?.recent ?? [];

  return (
    <AppShell active="/processing">
      <div className="rise">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-[22px] font-semibold tracking-[-0.01em]">{t("processing.title")}</h1>
            <p className="mt-1 max-w-[640px] text-[11.5px] leading-relaxed text-muted-foreground">
              {t("processing.subtitle")}
            </p>
          </div>
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={reload}>
            <RefreshCw className="h-3.5 w-3.5" /> {t("common.refresh")}
          </Button>
        </div>

        {loading ? (
          <div className="grid place-items-center py-24">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : error ? (
          <div className="mt-8 rounded-lg border hairline bg-[hsl(var(--surface-1))] p-6 text-center">
            <p className="text-[13px] font-medium">{t("processing.adminOnly")}</p>
            <p className="mt-1 text-[11.5px] text-muted-foreground">{error}</p>
          </div>
        ) : (
          <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_340px]">
            <div className="space-y-5">
              <WorkerPanel
                worker={worker}
                summary={data?.summary}
                setup={data?.setup}
                busy={busy === "pause"}
                onTogglePause={togglePause}
              />

              <DiagnosticPanel jobs={data?.diagnostics} onQueued={reload} />

              <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
                <h2 className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  {t("processing.recovery")}
                </h2>
                <RecoveryPanel
                  recovery={data?.recovery}
                  busy={busy === "recovery"}
                  onRun={handleRecovery}
                />
              </section>

              <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
                <h2 className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  {t("processing.queue")} · {queue.length}
                </h2>
                <QueuePanel
                  jobs={queue}
                  projectNames={data?.projectNames}
                  onRetry={handleRetry}
                  onCancel={handleCancel}
                  busyId={busy}
                />
              </section>

              <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
                <h2 className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  {t("processing.recent")}
                </h2>
                {recent.length ? (
                  <QueuePanel
                    jobs={recent}
                    projectNames={data?.projectNames}
                    onRetry={handleRetry}
                    onCancel={handleCancel}
                    busyId={busy}
                  />
                ) : (
                  <p className="text-[11.5px] text-muted-foreground">{t("processing.noRecent")}</p>
                )}
              </section>
            </div>

            <aside className="space-y-5">
              <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
                <h2 className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  {t("processing.settings")}
                </h2>
                <ModelSettings config={worker?.config} onSave={handleSave} busy={busy === "config"} />
              </section>

              <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
                <h2 className="mb-2 flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  <ShieldCheck className="h-3 w-3" /> {t("processing.logs")}
                </h2>
                <LogsPanel logs={data?.logs} />
              </section>
            </aside>
          </div>
        )}
      </div>
    </AppShell>
  );
}