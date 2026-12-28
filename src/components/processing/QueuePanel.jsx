import { Loader2, RotateCcw, XCircle } from "lucide-react";
import StatusBadge from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";

export default function QueuePanel({ jobs, projectNames, onRetry, onCancel, busyId }) {
  const { t } = useI18n();

  if (!jobs?.length) {
    return <p className="text-[11.5px] text-muted-foreground">{t("processing.queueEmpty")}</p>;
  }

  return (
    <ul className="space-y-2">
      {jobs.map((job) => {
        const busy = busyId === job.id;
        const canRetry = ["failed", "cancelled"].includes(job.status);
        const canCancel = ["queued"].includes(job.status);
        return (
          <li key={job.id} className="rounded-md border hairline bg-white/[0.02] p-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="min-w-0 truncate text-[11.5px] font-medium">
                {job.kind === "diagnostic"
                  ? t("processing.diagnosticLabel")
                  : projectNames?.[job.project_id] || job.project_id}
                <span className="ml-1.5 text-[10px] uppercase tracking-[0.1em] text-muted-foreground">
                  {job.kind === "ai_edit" ? "AI edit" : job.kind === "diagnostic" ? "whisper" : "render"}
                </span>
              </span>
              <StatusBadge status={job.status} />
            </div>

            <div className="mt-1.5 h-1 w-full overflow-hidden rounded bg-white/8">
              <div
                className="h-full rounded bg-primary/70 transition-[width]"
                style={{ width: `${Math.max(2, Math.min(100, job.progress ?? 0))}%` }}
              />
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-muted-foreground">
              {job.stage ? <span>{job.stage}</span> : null}
              <span className="mono-num">
                {t("processing.attempt")} {job.attempts ?? 0}
              </span>
              {job.priority ? <span className="mono-num">P{job.priority}</span> : null}
              {job.worker_id ? <span className="truncate">{job.worker_id}</span> : null}
            </div>

            {job.message ? <p className="mt-1 text-[10.5px] text-foreground/70">{job.message}</p> : null}
            {job.error ? <p className="mt-1 text-[10.5px] text-red-300/80">{job.error}</p> : null}

            {canRetry || canCancel ? (
              <div className="mt-2 flex gap-1.5">
                {canRetry ? (
                  <Button size="sm" variant="secondary" className="h-7 gap-1 px-2 text-[10.5px]" disabled={busy} onClick={() => onRetry(job)}>
                    {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <RotateCcw className="h-3 w-3" />}
                    {t("processing.retry")}
                  </Button>
                ) : null}
                {canCancel ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 gap-1 px-2 text-[10.5px] text-muted-foreground"
                    disabled={busy}
                    onClick={() => onCancel(job)}
                  >
                    <XCircle className="h-3 w-3" /> {t("processing.cancel")}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}