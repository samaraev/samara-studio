import { Check, Circle, Loader2, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { PHASE_LABEL_KEYS, PROGRESS_PHASES, jobPhase, phaseIndex, reportedPercent } from "@/lib/engine/job-phases";

// Kept for callers that only need the position in the checklist.
export function stageIndex(job) {
  return phaseIndex(job);
}

export default function ProgressStages({ job, workerOnline }) {
  const { t } = useI18n();
  const phase = jobPhase(job);
  const current = phase.index;
  const percent = reportedPercent(job);
  const closed = job?.status === "failed" || job?.status === "cancelled";

  return (
    <div className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          {t("delivery.progress")}
        </p>
        {/* Only the machine's own number, and only once it has reported one. */}
        {percent !== null ? (
          <span className="text-[10.5px] text-muted-foreground mono-num">{percent}%</span>
        ) : null}
      </div>

      {job?.status === "queued" ? (
        <p className="mt-2 text-[11.5px] leading-relaxed text-amber-200/85">
          {workerOnline ? t("delivery.queued") : t("project.detail.waitingMachine")}
        </p>
      ) : null}

      {closed ? (
        <div className="mt-3 flex items-start gap-2 rounded-md border hairline bg-[hsl(var(--surface-2))] p-2.5">
          <X className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", job.status === "failed" ? "text-red-400" : "text-muted-foreground")} />
          <div className="min-w-0">
            <p className="text-[11.5px] font-medium">{t(phase.key)}</p>
            {job?.error || job?.message ? (
              <p className="mt-0.5 break-words text-[10.5px] leading-relaxed text-muted-foreground">
                {job.error || job.message}
              </p>
            ) : null}
          </div>
        </div>
      ) : (
        <ol className="mt-3 space-y-1.5">
          {PROGRESS_PHASES.map((id, index) => {
            const done = current > index;
            const active = current === index;
            return (
              <li key={id} className="flex items-center gap-2 text-[11.5px]">
                {done ? (
                  <Check className="h-3 w-3 shrink-0 text-emerald-400" />
                ) : active ? (
                  <Loader2 className="h-3 w-3 shrink-0 animate-spin text-primary" />
                ) : (
                  <Circle className="h-2.5 w-2.5 shrink-0 text-white/20" />
                )}
                <span
                  className={cn(
                    done ? "text-foreground/70" : active ? "text-foreground" : "text-muted-foreground/70",
                  )}
                >
                  {t(PHASE_LABEL_KEYS[id])}
                </span>
              </li>
            );
          })}
        </ol>
      )}

      {job?.message && !closed ? (
        <p className="mt-3 border-t hairline pt-2 text-[10.5px] leading-relaxed text-muted-foreground">
          {job.message}
        </p>
      ) : null}
    </div>
  );
}