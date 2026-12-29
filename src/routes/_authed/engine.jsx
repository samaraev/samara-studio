import { useCallback, useEffect, useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { requireOperatorRoute } from "@/lib/adminGuard";
import { KeyRound, Loader2, RefreshCw } from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import AttemptsTable from "@/components/engine/AttemptsTable";
import AttemptDetail from "@/components/engine/AttemptDetail";
import { Button } from "@/components/ui/button";
import { getAttemptDetail, getEngineOverview } from "@/lib/engine-fns";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authed/engine")({
  beforeLoad: requireOperatorRoute,
  head: () => ({ meta: [{ title: "Engine diagnostics — Samara Studio" }] }),
  component: EnginePage,
});

function EnginePage() {
  const { t } = useI18n();
  const load = useServerFn(getEngineOverview);
  const loadDetail = useServerFn(getAttemptDetail);

  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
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
        setError(failure?.message || t("processing.adminOnly"));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tick, load, t]);

  useEffect(() => {
    const timer = setInterval(reload, 8000);
    return () => clearInterval(timer);
  }, [reload]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    loadDetail({ data: { attemptId: selectedId } })
      .then((result) => {
        if (!cancelled) setDetail(result);
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, loadDetail]);

  return (
    <AppShell active="/engine">
      <div className="rise">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-[22px] font-semibold tracking-[-0.01em]">{t("engine.title")}</h1>
            <p className="mt-1 max-w-[640px] text-[11.5px] leading-relaxed text-muted-foreground">
              {t("engine.subtitle")}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" className="gap-1.5" asChild>
              <Link to="/engine-credentials">
                <KeyRound className="h-3.5 w-3.5" /> {t("engineCred.title")}
              </Link>
            </Button>
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={reload}>
              <RefreshCw className="h-3.5 w-3.5" /> {t("common.refresh")}
            </Button>
          </div>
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
          <div className="mt-6 space-y-5">
            <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{t("engine.contract")}</p>
                  <p className="mt-0.5 text-[12px] text-foreground/90">{data?.contract?.name}</p>
                  <p className="text-[10.5px] text-muted-foreground mono-num">v{data?.contract?.version}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{t("engine.cost")}</p>
                  <p className="mt-0.5 text-[12px] text-foreground/90">{data?.costModel?.mode}</p>
                  <p className="text-[10.5px] text-muted-foreground">
                    {data?.enforceCredits ? t("engine.state.held") : t("engine.state.not_billable")}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{t("engine.attempts")}</p>
                  <p className="mt-0.5 text-[12px] text-foreground/90 mono-num">{data?.attempts?.length ?? 0}</p>
                  <p className="text-[10.5px] text-muted-foreground">
                    {data?.enginePinned ? t("engine.pinned") : data?.worker?.engine_version || "—"}
                  </p>
                </div>
              </div>
              {!data?.engineTokenConfigured ? (
                <p className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] leading-relaxed text-amber-200/90">
                  {t("engine.tokenMissing")}
                </p>
              ) : null}
            </section>

            <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
              <h2 className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                {t("engine.attempts")}
              </h2>
              <AttemptsTable
                attempts={data?.attempts ?? []}
                selectedId={selectedId}
                onSelect={(id) => setSelectedId((current) => (current === id ? "" : id))}
              />
              <AttemptDetail
                attempt={detail}
                loading={detailLoading && Boolean(selectedId)}
                onClose={() => setSelectedId("")}
              />
            </section>
          </div>
        )}
      </div>
    </AppShell>
  );
}