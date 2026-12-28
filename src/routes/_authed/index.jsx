import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { Plus, Sparkles } from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import ProjectCard from "@/components/dashboard/ProjectCard";
import WorkerCard from "@/components/dashboard/WorkerCard";
import StatusBadge from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/")({
  head: () => ({ meta: [{ title: "Projects — Samara Studio" }] }),
  component: DashboardPage,
});

// Placeholder data for the first render; replaced by the workspace query below in the build.
const SAMPLE_PROJECTS = [
  {
    id: "sample-1",
    name: "Launch teaser — vertical cut",
    mode: "ai",
    status: "ready",
    aspect_ratio: "9:16",
    duration_seconds: 47,
    caption_count: 14,
    updated_date: "2026-12-27T18:20:00Z",
  },
  {
    id: "sample-2",
    name: "Founder interview — episode 12",
    mode: "ai",
    status: "rendering",
    aspect_ratio: "16:9",
    duration_seconds: 1492,
    caption_count: 218,
    updated_date: "2026-12-26T09:05:00Z",
  },
  {
    id: "sample-3",
    name: "Course module 3 — manual edit",
    mode: "manual",
    status: "draft",
    aspect_ratio: "16:9",
    duration_seconds: 604,
    updated_date: "2026-12-22T14:40:00Z",
  },
];

const SAMPLE_JOBS = [
  { id: "j1", kind: "final_render", status: "rendering", progress: 62, project: "Founder interview — episode 12" },
  { id: "j2", kind: "ai_edit", status: "completed", progress: 100, project: "Launch teaser — vertical cut" },
  { id: "j3", kind: "final_render", status: "failed", progress: 41, project: "Event recap — 4K" },
];

function DashboardPage() {
  const { t, lang } = useI18n();
  const [filter, setFilter] = useState("all");

  const projects = SAMPLE_PROJECTS.filter((p) =>
    filter === "all" ? true : filter === "ai" ? p.mode === "ai" : p.mode === "manual",
  );

  return (
    <AppShell active="/">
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

        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_280px]">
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
              <span className="ml-auto pb-1 text-[11px] text-muted-foreground">
                {t("dashboard.sampleNotice")}
              </span>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {projects.map((project) => (
                <ProjectCard key={project.id} project={project} />
              ))}
            </div>
          </div>

          <aside className="space-y-4">
            <WorkerCard worker={{ name: "Samara Windows worker · RTX 5070 Ti", last_seen_at: "2026-12-28T17:10:00Z" }} />
            <div className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
              <p className="text-[12px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                {t("dashboard.activity")}
              </p>
              <ul className="mt-3 space-y-3">
                {SAMPLE_JOBS.map((job) => (
                  <li key={job.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[12px] text-foreground/90">{job.project}</span>
                      <StatusBadge status={job.status} />
                    </div>
                    <div className="h-0.5 w-full overflow-hidden rounded bg-white/8">
                      <div
                        className={cn(
                          "h-full rounded",
                          job.status === "failed" ? "bg-red-400/70" : "bg-primary/70",
                        )}
                        style={{ width: `${job.progress}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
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