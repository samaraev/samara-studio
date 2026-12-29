import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { requireOperatorRoute } from "@/lib/adminGuard";
import { toast } from "sonner";
import { Archive, Loader2, ShieldAlert } from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import RetentionTable from "@/components/retention/RetentionTable";
import { Button } from "@/components/ui/button";
import { getRetentionOverview, recordRetentionRun } from "@/lib/retention-fns";
import { formatBytes } from "@/lib/storage/limits";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authed/retention")({
  beforeLoad: requireOperatorRoute,
  head: () => ({ meta: [{ title: "Retention — Samara Studio" }] }),
  component: RetentionPage,
});

const COPY = {
  en: {
    title: "Delivery retention",
    subtitle:
      "Reads the real delivery records. A dry run never deletes anything; live deletion stays disabled until it is switched on in the platform settings.",
    scan: "Run dry run",
    scanning: "Scanning",
    scanned: "Deliveries scanned",
    eligible: "Expired and reclaimable",
    reclaimable: "Reclaimable storage",
    blocked: "Protected by an active job",
    unresolved: "Unknown delivery date",
    disabled: "Live deletion is disabled",
    disabledBody:
      "Nothing in this page can delete a file while deletion is off. Original uploads are never part of a retention run.",
    rows: "Deliveries",
    runs: "Run history",
    noRuns: "No runs recorded yet.",
    done: "Dry run recorded. Nothing was deleted.",
    denied: "Only the workspace operator can manage retention.",
    modes: { dry_run: "Dry run", delete: "Deletion" },
    statuses: { completed: "Completed", failed: "Failed", blocked: "Blocked" },
  },
  ru: {
    title: "Хранение доставок",
    subtitle:
      "Читает реальные записи доставок. Пробный запуск ничего не удаляет; живое удаление отключено, пока не включено в настройках платформы.",
    scan: "Пробный запуск",
    scanning: "Сканирование",
    scanned: "Проверено доставок",
    eligible: "Истекло и можно освободить",
    reclaimable: "Освобождаемый объём",
    blocked: "Защищено активной задачей",
    unresolved: "Дата доставки неизвестна",
    disabled: "Живое удаление отключено",
    disabledBody:
      "Пока удаление выключено, эта страница не может удалить файл. Исходные загрузки никогда не участвуют в очистке.",
    rows: "Доставки",
    runs: "История запусков",
    noRuns: "Запусков пока не было.",
    done: "Пробный запуск записан. Ничего не удалено.",
    denied: "Управлять хранением может только оператор.",
    modes: { dry_run: "Пробный", delete: "Удаление" },
    statuses: { completed: "Завершён", failed: "Ошибка", blocked: "Заблокирован" },
  },
};

function RetentionPage() {
  const { lang } = useI18n();
  const copy = COPY[lang] ?? COPY.en;
  const load = useServerFn(getRetentionOverview);
  const runScan = useServerFn(recordRetentionRun);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);

  const reload = useCallback(() => {
    setLoading(true);
    load()
      .then((result) => {
        setData(result);
        setDenied(false);
      })
      .catch(() => setDenied(true))
      .finally(() => setLoading(false));
  }, [load]);

  useEffect(() => {
    reload();
  }, [reload]);

  const handleScan = async () => {
    setBusy(true);
    try {
      const result = await runScan({ data: { mode: "dry_run" } });
      if (result.ok) toast.success(copy.done);
      reload();
    } catch (error) {
      toast.error(error?.message || copy.denied);
    } finally {
      setBusy(false);
    }
  };

  if (denied) {
    return (
      <AppShell active="/retention">
        <div className="py-20 text-center">
          <ShieldAlert className="mx-auto h-5 w-5 text-muted-foreground" />
          <p className="mt-2 text-[13px] font-medium">{copy.denied}</p>
        </div>
      </AppShell>
    );
  }

  const summary = data?.summary;

  return (
    <AppShell active="/retention">
      <div className="rise">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[26px] font-semibold tracking-[-0.01em]">{copy.title}</h1>
            <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">{copy.subtitle}</p>
          </div>
          <Button size="sm" className="gap-1.5" onClick={handleScan} disabled={busy || loading}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Archive className="h-3.5 w-3.5" />}
            {busy ? copy.scanning : copy.scan}
          </Button>
        </div>

        <div className="mt-5 rounded-lg border border-amber-400/25 bg-amber-400/[0.06] p-3">
          <p className="flex items-center gap-1.5 text-[11.5px] font-medium text-amber-200">
            <ShieldAlert className="h-3.5 w-3.5" /> {copy.disabled}
          </p>
          <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">{copy.disabledBody}</p>
        </div>

        {loading && !data ? (
          <div className="grid place-items-center py-20">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {[
                [copy.scanned, summary?.scanned ?? 0],
                [copy.eligible, summary?.eligible ?? 0],
                [copy.reclaimable, formatBytes(summary?.reclaimableBytes ?? 0)],
                [copy.blocked, summary?.blockedActive ?? 0],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-3">
                  <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{label}</p>
                  <p className="mt-1 text-[20px] font-semibold leading-none mono-num">{value}</p>
                </div>
              ))}
            </div>

            {summary?.unresolved ? (
              <p className="mt-2 text-[10.5px] text-muted-foreground">
                {copy.unresolved}: <span className="mono-num">{summary.unresolved}</span>
              </p>
            ) : null}

            <section className="mt-7">
              <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                {copy.rows}
              </h2>
              <RetentionTable rows={data?.rows ?? []} lang={lang} />
            </section>

            <section className="mt-7">
              <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                {copy.runs}
              </h2>
              {data?.runs?.length ? (
                <ul className="space-y-1.5">
                  {data.runs.map((run) => (
                    <li
                      key={run.id}
                      className="flex flex-wrap items-center gap-2 rounded border hairline bg-white/[0.02] px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="text-foreground/85">{copy.modes[run.mode] ?? run.mode}</span>
                      <span className="text-muted-foreground">
                        {run.scanned ?? 0} / {run.eligible ?? 0} / {run.deleted ?? 0}
                      </span>
                      <span className="text-muted-foreground mono-num">{formatBytes(run.freed_bytes ?? 0)}</span>
                      <span
                        className={
                          run.status === "completed"
                            ? "text-emerald-300/90"
                            : run.status === "blocked"
                              ? "text-amber-200/90"
                              : "text-red-300/90"
                        }
                      >
                        {copy.statuses[run.status] ?? run.status}
                      </span>
                      <span className="ml-auto text-[10px] text-muted-foreground/80 mono-num">
                        {run.actor_email} ·{" "}
                        {run.created_date
                          ? new Date(run.created_date).toLocaleString(lang === "ru" ? "ru-RU" : "en-GB", {
                              day: "2-digit",
                              month: "short",
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : "—"}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11.5px] text-muted-foreground">{copy.noRuns}</p>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}