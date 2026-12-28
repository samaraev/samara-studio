import { Link } from "@tanstack/react-router";
import { Clock, Film, Sparkles, Wand2 } from "lucide-react";
import StatusBadge from "@/components/StatusBadge";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const ASPECT_LABEL = { "16:9": "16:9", "9:16": "9:16", "1:1": "1:1", "4:5": "4:5" };

export default function ProjectCard({ project }) {
  const { t, lang } = useI18n();
  const isAi = project.mode === "ai";
  const updated = project.updated_date
    ? new Date(project.updated_date).toLocaleDateString(lang === "ru" ? "ru-RU" : "en-GB", {
        day: "2-digit",
        month: "short",
      })
    : "";

  return (
    <Link
      to="/projects/$projectId"
      params={{ projectId: project.id }}
      className="group block overflow-hidden rounded-lg border hairline bg-[hsl(var(--surface-1))] transition-all hover:border-white/20 hover:bg-[hsl(var(--surface-2))]"
    >
      <div className="relative aspect-[16/9] overflow-hidden bg-[hsl(var(--surface-2))]">
        {project.thumbnail_url ? (
          <img
            src={project.thumbnail_url}
            alt=""
            className="h-full w-full object-cover opacity-90 transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="checker flex h-full w-full items-center justify-center">
            <Film className="h-6 w-6 text-white/15" strokeWidth={1.25} />
          </div>
        )}
        <div className="absolute left-2.5 top-2.5 flex items-center gap-1.5">
          <span className="rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-white/80 backdrop-blur">
            {ASPECT_LABEL[project.aspect_ratio] ?? "16:9"}
          </span>
          {isAi ? (
            <span className="flex items-center gap-1 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-primary backdrop-blur">
              <Sparkles className="h-2.5 w-2.5" /> AI
            </span>
          ) : (
            <span className="flex items-center gap-1 rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-medium text-white/70 backdrop-blur">
              <Wand2 className="h-2.5 w-2.5" /> {t("dashboard.filters.manual")}
            </span>
          )}
        </div>
        <div className="absolute bottom-2.5 right-2.5">
          <StatusBadge status={project.status} className="bg-black/55 backdrop-blur" />
        </div>
      </div>
      <div className="px-3.5 py-3">
        <p className="truncate text-[13.5px] font-medium text-foreground">
          {project.name || t("project.new.namePlaceholder")}
        </p>
        <div className="mt-1.5 flex items-center gap-3 text-[11px] text-muted-foreground">
          <span className={cn("flex items-center gap-1")}>
            <Clock className="h-3 w-3" strokeWidth={1.75} />
            {updated}
          </span>
          {project.duration_seconds ? (
            <span className="mono-num">
              {Math.floor(project.duration_seconds / 60)}:
              {String(Math.round(project.duration_seconds % 60)).padStart(2, "0")}
            </span>
          ) : null}
          {project.caption_count ? <span>{project.caption_count} CC</span> : null}
        </div>
      </div>
    </Link>
  );
}