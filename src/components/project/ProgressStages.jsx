import { Check, Circle, Loader2 } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const STAGES = [
  "delivery.stage.upload",
  "delivery.stage.analyse",
  "delivery.stage.transcribe",
  "delivery.stage.understand",
  "delivery.stage.select",
  "delivery.stage.build",
  "delivery.stage.effects",
  "delivery.stage.render",
  "delivery.stage.prepare",
];

// Which stage the worker is on, from the stage and status it actually reported. A stage is
// never shown as done unless the worker has moved past it.
export function stageIndex(job) {
  if (!job) return -1;
  if (job.status === "queued") return -1;
  if (job.status === "completed") return STAGES.length;
  if (job.status === "cleaning") return STAGES.length - 1;
  const stage = String(job.stage || "");
  if (stage.includes("download")) return 1;
  if (stage.includes("audio") || stage.includes("transcribe")) return 2;
  if (stage.includes("analysis")) return 3;
  if (stage.includes("plan")) return 4;
  if (stage.includes("edl")) return 5;
  if (stage.includes("render")) return 6;
  if (stage.includes("upload")) return 7;
  if (job.status === "analysing") return 3;
  if (job.status === "rendering") return 6;
  if (job.status === "uploading") return 7;
  if (job.status === "downloading") return 1;
  return 0;
}

export default function ProgressStages({ job, workerOnline }) {
  const { t } = useI18n();
  const current = stageIndex(job);

  return (
    <div className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          {t("delivery.progress")}
        </p>
        <span className="text-[10.5px] text-muted-foreground mono-num">{job?.progress ?? 0}%</span>
      </div>

      {job?.status === "queued" ? (
        <p className="mt-2 text-[11.5px] leading-relaxed text-amber-200/85">
          {workerOnline ? t("delivery.queued") : t("project.detail.waitingMachine")}
        </p>
      ) : null}

      <ol className="mt-3 space-y-1.5">
        {STAGES.map((key, index) => {
          const done = current > index;
          const active = current === index;
          return (
            <li key={key} className="flex items-center gap-2 text-[11.5px]">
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
                {t(key)}
              </span>
            </li>
          );
        })}
      </ol>

      {job?.message ? (
        <p className="mt-3 border-t hairline pt-2 text-[10.5px] leading-relaxed text-muted-foreground">{job.message}</p>
      ) : null}
    </div>
  );
}