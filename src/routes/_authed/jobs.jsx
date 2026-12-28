import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Loader2, ShieldAlert } from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import StatusBadge from "@/components/StatusBadge";
import JobTimeline from "@/components/project/JobTimeline";
import { getJobs } from "@/lib/server-fns";
import { useServerFn } from "@tanstack/react-start";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authed/jobs")({
  head: () => ({ meta: [{ title: "Job queue — Samara Studio" }] }),
  component: JobsPage,
});

function JobsPage() {
  const { t, lang } = useI18n();
  const load = useServerFn(getJobs);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);

  const reload = useCallback(() => setTick((value) => value + 1), []);

  useEffect(() => {
    let cancelled = false;
    load()
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [load, tick]);

  const active = (data?.jobs ?? []).filter((job) =>
    ["queued", "downloading", "analysing", "rendering", "uploading", "cleaning"].includes(job.status),
  );

  return (
    <AppShell active="/jobs">
      <div className="rise">
        <h1 className="text-[22px] font-semibold tracking-[-0.01em]">{t("jobs.title")}</h1>
        <p className="mt-1 max-w-xl text-[12.5px] leading-relaxed text-muted-foreground">{t("jobs.subtitle")}</p>

        {loading ? (
          <div className="grid place-items-center py-16">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="mt-7 grid gap-7 lg:grid-cols-[1fr_320px]">
            <div>
              <div className="mb-3 flex items-center gap-3 text-[11px] text-muted-foreground">
                <span className="mono-num">{data?.jobs?.length ?? 0}</span>
                <span>·</span>
                <span>
                  {t("dashboard.stat.inProgress")}: <span className="mono-num">{active.length}</span>
                </span>
              </div>

              {!data?.jobs?.length ? (
                <div className="rounded-lg border border-dashed hairline p-8 text-center">
                  <p className="text-[12.5px] text-foreground/70">{t("jobs.empty")}</p>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border hairline scroll-thin">
                  <table className="w-full min-w-[560px] text-left text-[11.5px]">
                    <thead className="bg-white/[0.03] text-[10px] uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2 font-medium">{t("dashboard.title")}</th>
                        <th className="px-3 py-2 font-medium">{t("jobs.progress")}</th>
                        <th className="px-3 py-2 font-medium">{t("jobs.engine")}</th>
                        <th className="px-3 py-2 font-medium">{t("jobs.worker")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(data?.jobs ?? []).map((job) => (
                        <tr key={job.id} className="border-t hairline">
                          <td className="px-3 py-2">
                            <Link
                              to="/projects/$projectId"
                              params={{ projectId: job.project_id }}
                              className="hover:text-primary"
                            >
                              {data.projectNames[job.project_id] || job.project_id}
                            </Link>
                            <div className="mt-0.5 flex items-center gap-1.5">
                              <span className="text-[10px] text-muted-foreground">
                                {job.kind === "ai_edit" ? t("dashboard.filters.ai") : t("editor.render")}
                              </span>
                              <StatusBadge status={job.status} />
                            </div>
                          </td>
                          <td className="px-3 py-2 mono-num text-muted-foreground">
                            <div className="flex items-center gap-2">
                              <span className="w-8">{job.progress ?? 0}%</span>
                              <span className="h-0.5 w-16 overflow-hidden rounded bg-white/10">
                                <span
                                  className="block h-full bg-primary/70"
                                  style={{ width: `${job.progress ?? 0}%` }}
                                />
                              </span>
                            </div>
                          </td>
                          <td className="px-3 py-2 text-[10.5px] text-muted-foreground">
                            {job.engine === "test" ? t("jobs.engine.test") : t("jobs.engine.production")}
                          </td>
                          <td className="px-3 py-2 text-[10.5px] text-muted-foreground">
                            {job.worker_id || "—"}
                            <div className="mono-num">
                              {new Date(job.created_date).toLocaleString(lang === "ru" ? "ru-RU" : "en-GB", {
                                day: "2-digit",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <aside className="space-y-4">
              {data?.isAdmin ? (
                <div className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-3">
                  <h2 className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                    {t("jobs.runTest")}
                  </h2>
                  <JobTimeline jobs={active.slice(0, 3)} isAdmin onChanged={reload} />
                </div>
              ) : (
                <div className="flex items-start gap-2 rounded-lg border hairline bg-[hsl(var(--surface-1))] p-3">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 text-muted-foreground" />
                  <div>
                    <p className="text-[11.5px] font-medium">{t("jobs.adminOnly")}</p>
                    <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted-foreground">
                      {t("jobs.adminOnlyBody")}
                    </p>
                  </div>
                </div>
              )}

              <div className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-3">
                <h2 className="mb-1 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  {t("jobs.tokenTitle")}
                </h2>
                <p className="text-[10.5px] leading-relaxed text-muted-foreground">{t("jobs.tokenBody")}</p>
                <code className="mt-2 block rounded bg-black/40 px-2 py-1.5 text-[10px] text-foreground/70">
                  POST /api/public-routes/worker · {"{ action }"}
                </code>
              </div>
            </aside>
          </div>
        )}
      </div>
    </AppShell>
  );
}