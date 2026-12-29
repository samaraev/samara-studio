import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Coins, Loader2, Plus, Sparkles } from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import ProjectCard from "@/components/dashboard/ProjectCard";
import WorkerCard from "@/components/dashboard/WorkerCard";
import StatusBadge from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { listWorkspace } from "@/lib/server-fns";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/dashboard")({
  head: () => ({ meta: [{ title: "Projects — Samara Studio" }] }),
  component: DashboardPage,
});

function DashboardPage() {
  const { t, lang } = useI18n();
  const load = useServerFn(listWorkspace);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    let cancelled = false;
    load()
      .then((result) => {
        if (!cancelled) {
          setData(result);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [load]);

  const projects = (data?.projects ?? []).filter((project) =>
    filter === "all" ? true : filter === "ai" ? project.mode === "ai" : project.mode === "manual",
  );
  const jobs = data?.jobs ?? [];
  const inProgress = jobs.filter((job) =>
    ["queued", "downloading", "analysing", "rendering", "uploading", "cleaning"].includes(job.status),
  ).length;
  const renders = jobs.filter((job) => job.kind === "final_render" && job.status === "completed").length;

  return (
    <AppShell active="/dashboard">
      <div className="rise">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[26px] font-semibold tracking-[-0.01em]">{t("dashboard.title")}</h1>
            <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-muted-foreground">
              {t("dashboard.subtitle")}
            </p>
          </div>
          <Button asChild size="sm" className="gap-1.5">
            <Link to="/projects/new">
              <Plus className="h-4 w-4" strokeWidth={2} />
              {t("dashboard.newProject")}
            </Link>
          </Button>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-6 border-b hairline pb-3 text-[11px] text-muted-foreground">
          <span>
            {t("dashboard.stat.projects")}{" "}
            <span className="ml-1 text-[13px] font-medium text-foreground mono-num">
              {data?.projects?.length ?? 0}
            </span>
          </span>
          <span>
            {t("dashboard.stat.renders")}{" "}
            <span className="ml-1 text-[13px] font-medium text-foreground mono-num">{renders}</span>
          </span>
          <span>
            {t("dashboard.stat.inProgress")}{" "}
            <span className="ml-1 text-[13px] font-medium text-foreground mono-num">{inProgress}</span>
          </span>
          <span>
            {lang === "ru" ? "Доставлено" : "Delivered"}{" "}
            <span className="ml-1 text-[13px] font-medium text-foreground mono-num">
              {data?.buckets?.delivered ?? 0}
            </span>
          </span>
          <span>
            {lang === "ru" ? "Ошибки" : "Failed"}{" "}
            <span className="ml-1 text-[13px] font-medium text-foreground mono-num">
              {data?.buckets?.failed ?? 0}
            </span>
          </span>
        </div>

        {data?.pendingReview?.length ? (
          <section className="mt-5 rounded-lg border border-primary/25 bg-primary/[0.06] p-3">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-primary/90">
              {lang === "ru" ? "Ждёт вашей проверки" : "Waiting for your review"}
            </p>
            <ul className="mt-2 space-y-1.5">
              {data.pendingReview.slice(0, 4).map((proposal) => (
                <li key={proposal.id} className="flex flex-wrap items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-[12px]">
                    {data.projectNames?.[proposal.project_id] || proposal.project_id}
                  </span>
                  <span className="text-[10px] text-muted-foreground mono-num">
                    {lang === "ru" ? `версия ${proposal.version}` : `version ${proposal.version}`}
                  </span>
                  <Button asChild size="sm" variant="outline" className="h-7 gap-1 px-2 text-[11px]">
                    <Link to="/review/$projectId" params={{ projectId: proposal.project_id }}>
                      {lang === "ru" ? "Проверить" : "Review"}
                    </Link>
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_280px]">
          <div>
            <div className="flex items-center gap-1 border-b hairline pb-2">
              {[
                ["all", "dashboard.filters.all"],
                ["ai", "dashboard.filters.ai"],
                ["manual", "dashboard.filters.manual"],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={cn(
                    "-mb-2 border-b-2 px-3 pb-2 text-[12.5px] transition-colors",
                    filter === key
                      ? "border-primary text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t(label)}
                </button>
              ))}
            </div>

            {loading ? (
              <div className="grid place-items-center py-20">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : !data?.projects?.length ? (
              <div className="mt-5 grid place-items-center rounded-lg border border-dashed hairline py-16 text-center">
                <div>
                  <p className="text-[13px] font-medium">{t("dashboard.empty.title")}</p>
                  <p className="mx-auto mt-1 max-w-xs text-[11.5px] leading-relaxed text-muted-foreground">
                    {t("dashboard.empty.body")}
                  </p>
                  <Button asChild size="sm" className="mt-4 gap-1.5">
                    <Link to="/projects/new">
                      <Plus className="h-3.5 w-3.5" /> {t("dashboard.empty.cta")}
                    </Link>
                  </Button>
                </div>
              </div>
            ) : (
              <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {projects.map((project) => (
                  <ProjectCard key={project.id} project={project} />
                ))}
              </div>
            )}
          </div>

          <aside className="space-y-4">
            <div className="rounded-lg border border-primary/25 bg-primary/[0.06] p-4">
              <div className="flex items-center justify-between">
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-primary/90">
                  {lang === "ru" ? "Кредиты" : "Credits"}
                </p>
                <Coins className="h-3.5 w-3.5 text-primary" />
              </div>
              <p className="mt-1.5 text-[26px] font-semibold leading-none mono-num">
                {data?.wallet?.available ?? 0}
              </p>
              <p className="mt-1 text-[10.5px] text-muted-foreground mono-num">
                {lang === "ru"
                  ? `Доступно · ${data?.wallet?.reserved ?? 0} зарезервировано`
                  : `Available · ${data?.wallet?.reserved ?? 0} reserved`}
              </p>
              <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                {lang === "ru"
                  ? `1 видео = ${data?.wallet?.creditsPerVideo ?? 1} кредит`
                  : `1 video = ${data?.wallet?.creditsPerVideo ?? 1} credit`}
              </p>
              <Button asChild size="sm" variant="outline" className="mt-3 w-full gap-1.5">
                <Link to="/billing">{lang === "ru" ? "Купить кредиты" : "Buy credits"}</Link>
              </Button>
            </div>

            <WorkerCard worker={data?.worker} />

            <div className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
              <p className="text-[12px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                {t("dashboard.activity")}
              </p>
              {jobs.length ? (
                <ul className="mt-3 space-y-3">
                  {jobs.slice(0, 5).map((job) => (
                    <li key={job.id} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <Link
                          to="/projects/$projectId"
                          params={{ projectId: job.project_id }}
                          className="truncate text-[12px] text-foreground/90 hover:text-primary"
                        >
                          {data.projectNames?.[job.project_id] || job.project_id}
                        </Link>
                        <StatusBadge status={job.status} />
                      </div>
                      <div className="h-0.5 w-full overflow-hidden rounded bg-white/8">
                        <div
                          className={cn(
                            "h-full rounded",
                            job.status === "failed" ? "bg-red-400/70" : "bg-primary/70",
                          )}
                          style={{ width: `${job.progress ?? 0}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-[11px] text-muted-foreground">{t("dashboard.activity.empty")}</p>
              )}
            </div>

            <div className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
              <p className="text-[12px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                {t("review.notifications.title")}
              </p>
              {data?.notifications?.length ? (
                <ul className="mt-3 space-y-2">
                  {data.notifications.slice(0, 4).map((item) => (
                    <li key={item.id} className="flex gap-2">
                      <span
                        className={cn(
                          "mt-1 h-1.5 w-1.5 shrink-0 rounded-full",
                          item.status === "unread" ? "bg-primary" : "bg-white/15",
                        )}
                      />
                      <div className="min-w-0">
                        <p className="text-[11.5px] font-medium leading-snug">{item.title}</p>
                        <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted-foreground">{item.body}</p>
                        {item.project_id ? (
                          <Link
                            to="/review/$projectId"
                            params={{ projectId: item.project_id }}
                            className="text-[10.5px] text-primary hover:underline"
                          >
                            {lang === "ru" ? "Открыть проверку" : "Open review"}
                          </Link>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-[11px] text-muted-foreground">{t("review.notifications.empty")}</p>
              )}
            </div>

            <div className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
              <p className="text-[12px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                {lang === "ru" ? "Последние заказы" : "Recent orders"}
              </p>
              {data?.orders?.length ? (
                <ul className="mt-3 space-y-2">
                  {data.orders.map((order) => (
                    <li key={order.id} className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-[11.5px]">
                        {order.plan_name || order.plan_code || order.tokens}
                      </span>
                      <span className="shrink-0 text-[10.5px] text-muted-foreground mono-num">
                        {((order.total_cents ?? 0) / 100).toFixed(2)} {order.currency}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-[11px] text-muted-foreground">
                  {lang === "ru" ? "Заказов пока нет." : "No orders yet."}
                </p>
              )}
              <Button asChild size="sm" variant="outline" className="mt-3 w-full gap-1.5">
                <Link to="/billing">{t("nav.billing")}</Link>
              </Button>
            </div>

            <div className="rounded-lg border border-primary/20 bg-primary/[0.06] p-4">
              <div className="flex items-center gap-2 text-primary">
                <Sparkles className="h-3.5 w-3.5" />
                <span className="text-[12px] font-medium">{t("brand.tagline")}</span>
              </div>
              <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">
                {lang === "ru"
                  ? "Монтаж занимает минуты, а не вечера: ИИ собирает черновик, вы правите таймлайн."
                  : "Editing takes minutes, not evenings: AI drafts the cut, you refine the timeline."}
              </p>
            </div>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}