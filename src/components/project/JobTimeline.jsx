import StatusBadge from "@/components/StatusBadge";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export default function JobTimeline({ jobs }) {
  const { t, lang } = useI18n();

  if (!jobs?.length) {
    return <p className="text-[11.5px] text-muted-foreground">{t("dashboard.activity.empty")}</p>;
  }

  return (
    <ul className="space-y-2">
      {jobs.map((job) => (
        <li key={job.id} className="rounded-md border hairline bg-white/[0.02] p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11.5px] font-medium">
              {job.kind === "ai_edit" ? t("dashboard.filters.ai") : t("editor.render")}
            </span>
            <StatusBadge status={job.status} />
          </div>

          <div className="mt-1.5 h-1 w-full overflow-hidden rounded bg-white/8">
            <div
              className={cn(
                "h-full rounded transition-all",
                job.status === "failed" ? "bg-red-400/70" : "bg-primary/70",
              )}
              style={{ width: `${job.progress ?? 0}%` }}
            />
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-muted-foreground">
            <span className="mono-num">{job.progress ?? 0}%</span>
            <span>·</span>
            <span>
              {t("jobs.engine")}:{" "}
              {job.engine === "test" ? t("jobs.engine.test") : t("jobs.engine.production")}
            </span>
            {job.claimed_at ? <span>· {t("jobs.claimed")}</span> : <span>· {t("jobs.unclaimed")}</span>}
            {job.cleaned_at ? <span>· {t("jobs.cleaned")}</span> : null}
            <span className="ml-auto mono-num">
              {new Date(job.created_date).toLocaleString(lang === "ru" ? "ru-RU" : "en-GB", {
                day: "2-digit",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          </div>

          {job.message ? (
            <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">{job.message}</p>
          ) : null}
          {job.error ? <p className="mt-1 text-[10.5px] text-red-300">{job.error}</p> : null}

        </li>
      ))}
    </ul>
  );
}