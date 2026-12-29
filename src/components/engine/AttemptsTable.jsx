import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const OUTCOME_TONE = {
  completed: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  partial: "border-amber-500/30 bg-amber-500/10 text-amber-200",
  failed: "border-red-500/30 bg-red-500/10 text-red-300",
  cancelled: "border-white/15 bg-white/5 text-muted-foreground",
};

const COMPLETENESS_TONE = {
  complete: "text-emerald-300",
  partial: "text-amber-200",
  absent: "text-red-300",
};

function shortDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short", timeZone: "UTC" });
}

export default function AttemptsTable({ attempts = [], selectedId, onSelect }) {
  const { t } = useI18n();

  if (!attempts.length) {
    return <p className="text-[11.5px] text-muted-foreground">{t("engine.none")}</p>;
  }

  return (
    <div className="space-y-1.5">
      <div className="hidden grid-cols-[1.6fr_1fr_0.9fr_0.9fr_1fr_0.9fr] gap-2 px-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground md:grid">
        <span>{t("engine.job")}</span>
        <span>{t("engine.attempt")}</span>
        <span>{t("engine.outcome")}</span>
        <span>{t("engine.telemetry")}</span>
        <span>{t("engine.cost")}</span>
        <span>{t("engine.billing")}</span>
      </div>

      {attempts.map((attempt) => {
        const active = selectedId === attempt.id;
        const outcome = attempt.outcome || "cancelled";
        const completeness = attempt.completeness?.label ?? "absent";
        return (
          <button
            key={attempt.id}
            type="button"
            onClick={() => onSelect(attempt.id)}
            className={cn(
              "grid w-full grid-cols-2 gap-x-2 gap-y-1 rounded-md border px-2.5 py-2 text-left transition-colors md:grid-cols-[1.6fr_1fr_0.9fr_0.9fr_1fr_0.9fr] md:items-center",
              active
                ? "border-primary/50 bg-primary/10"
                : "border-transparent bg-[hsl(var(--surface-2))] hover:border-white/10",
            )}
          >
            <span className="col-span-2 min-w-0 md:col-span-1">
              <span className="block truncate text-[12px] text-foreground">
                {attempt.project_name || attempt.job_id}
              </span>
              <span className="block truncate text-[10px] text-muted-foreground">
                {attempt.job?.kind ?? "job"} · {attempt.job?.status ?? "unknown"} · {shortDate(attempt.received_at)}
              </span>
            </span>

            <span className="min-w-0">
              <span className="block truncate text-[11px] text-foreground/85">{attempt.attempt_id}</span>
              <span className="block text-[10px] text-muted-foreground">
                #{attempt.attempt_number} {attempt.engine_version ? `· ${attempt.engine_version}` : ""}
              </span>
            </span>

            <span
              className={cn(
                "w-fit rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-wider",
                OUTCOME_TONE[outcome] ?? OUTCOME_TONE.cancelled,
              )}
            >
              {outcome}
            </span>

            <span className={cn("text-[11px]", COMPLETENESS_TONE[completeness] ?? "text-muted-foreground")}>
              {t(`engine.${completeness === "absent" ? "unavailable" : completeness}`)}
              <span className="ml-1 text-[10px] text-muted-foreground mono-num">
                {attempt.completeness?.measured ?? 0}/{attempt.completeness?.fields ?? 0}
              </span>
            </span>

            <span className="text-[11px] text-foreground/85">
              <span className="mono-num">{attempt.cost?.credits ?? 0}</span>
              <span className="ml-1 text-[10px] text-muted-foreground">
                {attempt.cost?.basis ?? "—"}
              </span>
            </span>

            <span className="text-[11px] text-muted-foreground">{t(`engine.state.${attempt.billing?.state ?? "not_billable"}`)}</span>
          </button>
        );
      })}
    </div>
  );
}