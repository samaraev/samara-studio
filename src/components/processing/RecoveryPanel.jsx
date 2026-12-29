import { Button } from "@/components/ui/button";
import { Loader2, RotateCcw } from "lucide-react";
import { useI18n } from "@/lib/i18n";

function minutes(ms) {
  const value = Number(ms ?? 0);
  if (!Number.isFinite(value) || value <= 0) return "0";
  return String(Math.max(1, Math.round(value / 60000)));
}

function Metric({ label, value, tone = "" }) {
  return (
    <div className="rounded-md border hairline px-2.5 py-2">
      <div className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{label}</div>
      <div className={`mono-num mt-0.5 text-[13px] font-medium ${tone}`}>{value}</div>
    </div>
  );
}

// What the recovery sweep found and did. The point of the panel is visibility: a hold that is still
// reserved after its job ended is shown here with its age, so it cannot sit unnoticed.
export default function RecoveryPanel({ recovery, busy, onRun }) {
  const { t } = useI18n();
  const counts = recovery?.counts ?? null;
  const holds = recovery?.holds ?? [];
  const blocked = (recovery?.conflicts ?? []).filter((conflict) => conflict.blocked);

  return (
    <div>
      <p className="mb-3 text-[11px] leading-relaxed text-muted-foreground">{t("processing.recoveryHint")}</p>

      {counts ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Metric label={t("processing.recoveryChecked")} value={counts.checked ?? 0} />
          <Metric label={t("processing.recoveryPending")} value={counts.reconcile ?? 0} />
          <Metric
            label={t("processing.recoveryStale")}
            value={counts.stale_holds ?? 0}
            tone={counts.stale_holds ? "text-destructive" : ""}
          />
          <Metric label={t("processing.recoveryReserved")} value={counts.reserved_credits ?? 0} />
        </div>
      ) : (
        <p className="text-[11.5px] text-muted-foreground">{t("processing.recoveryClean")}</p>
      )}

      {holds.length ? (
        <ul className="mt-3 space-y-1.5">
          {holds.map((hold) => (
            <li
              key={hold.job_id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border hairline px-2.5 py-1.5 text-[11px]"
            >
              <span className="mono-num truncate text-muted-foreground">{hold.job_id}</span>
              <span className="flex items-center gap-2">
                <span className="text-muted-foreground">{hold.status ?? "unknown"}</span>
                <span className={hold.stale ? "mono-num text-destructive" : "mono-num"}>
                  {t("processing.recoveryHold")} {hold.held}
                </span>
                <span className="mono-num text-muted-foreground">
                  {t("processing.recoveryAge")} {minutes(hold.oldest_ms)}m
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {blocked.length ? (
        <p className="mt-3 text-[11px] leading-relaxed text-destructive">
          {blocked.length} × {blocked[0].reason}
        </p>
      ) : null}

      <Button size="sm" variant="secondary" className="mt-3 gap-1.5" onClick={onRun} disabled={busy}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
        {t("processing.recoveryRun")}
      </Button>
    </div>
  );
}