import { Link } from "@tanstack/react-router";
import { CheckCircle2, Loader2, RefreshCw, XCircle } from "lucide-react";
import ProgressStages from "@/components/project/ProgressStages";
import { Button } from "@/components/ui/button";
import { ACTIVE_JOB_STATUSES } from "@/lib/commerce/billing";
import { useI18n } from "@/lib/i18n";
import SettingsSummary from "./SettingsSummary";

// The processing screen: the real stages the machine reports, and the exact configuration this run
// was started with (from the job's own snapshot, not from the live project).
export default function ProcessingPanel({ job, project, presetId, workerOnline, proposal, onRetry }) {
  const { t, lang } = useI18n();
  const active = job ? ACTIVE_JOB_STATUSES.includes(job.status) : false;
  const done = job?.status === "completed";
  const failed = job ? ["failed", "cancelled"].includes(job.status) : false;

  const snapshot = job?.settings_snapshot;
  const settings = snapshot?.settings ?? project?.edit_settings ?? {};
  const preset = snapshot?.preset ?? presetId;
  const captured = snapshot?.captured_at ? new Date(snapshot.captured_at) : null;
  const capturedLabel = captured
    ? captured.toLocaleString(lang === "ru" ? "ru-RU" : "en-GB", { dateStyle: "short", timeStyle: "short" })
    : null;

  const title = done
    ? t("phase.ready")
    : failed
      ? job?.status === "cancelled"
        ? t("flow.processing.cancelled")
        : t("flow.processing.failed")
      : t("flow.processing.title");

  const body = done
    ? t("flow.processing.readyBody")
    : failed
      ? job?.error || job?.message || t("flow.processing.failed")
      : t("flow.processing.body");

  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <section className="rounded-2xl border hairline bg-[hsl(var(--surface-1))] p-4 sm:p-5">
        <div className="flex items-start gap-3">
          {done ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
          ) : failed ? (
            <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
          ) : (
            <Loader2 className="mt-0.5 h-5 w-5 shrink-0 animate-spin text-primary" />
          )}
          <div className="min-w-0">
            <h2 className="text-[15px] font-medium">{title}</h2>
            <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">{body}</p>
          </div>
        </div>
        <div className="mt-4">
          <ProgressStages job={job} workerOnline={workerOnline} />
        </div>
      </section>

      <section className="rounded-2xl border hairline bg-[hsl(var(--surface-1))] p-4">
        <SettingsSummary presetId={preset} settings={settings} title={t("flow.processing.settings")} />
        {capturedLabel ? (
          <p className="mt-2.5 text-[10px] text-muted-foreground">
            {t("flow.processing.snapshot", { date: capturedLabel })}
          </p>
        ) : null}
      </section>

      <div className="flex flex-wrap gap-2">
        {done && proposal ? (
          <Button asChild>
            <Link to="/review/$projectId" params={{ projectId: project.id }}>
              {t("flow.processing.review")}
            </Link>
          </Button>
        ) : null}
        {done && !proposal ? (
          <Button asChild>
            <Link to="/projects/$projectId" params={{ projectId: project.id }}>
              {t("flow.processing.openProject")}
            </Link>
          </Button>
        ) : null}
        {failed ? (
          <Button onClick={onRetry} className="gap-1.5">
            <RefreshCw className="h-3.5 w-3.5" />
            {t("flow.processing.retry")}
          </Button>
        ) : null}
        {!done ? (
          <Button variant="outline" asChild>
            <Link to="/projects/$projectId" params={{ projectId: project?.id }}>
              {t("flow.processing.openProject")}
            </Link>
          </Button>
        ) : null}
      </div>
    </div>
  );
}