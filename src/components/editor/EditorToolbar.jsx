import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ChevronDown,
  Film,
  Loader2,
  Pause,
  Play,
  Redo2,
  Scissors,
  Trash2,
  Undo2,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const ASPECTS = ["16:9", "9:16", "1:1", "4:5"];

export default function EditorToolbar({
  project,
  fps,
  playing,
  onTogglePlay,
  saveState,
  onSave,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  onSplit,
  onDelete,
  hasSelection,
  ripple,
  setRipple,
  zoom,
  setZoom,
  onAspect,
  onRender,
  renderBusy,
  currentFrame,
  formatTimecode,
}) {
  const { t } = useI18n();

  return (
    <header className="flex h-12 shrink-0 items-center gap-1.5 overflow-x-auto border-b hairline bg-[hsl(var(--surface-1))] px-2 scroll-thin sm:gap-2 sm:px-3">
      <Link
        to="/projects/$projectId"
        params={{ projectId: project.id }}
        className="flex items-center gap-1.5 rounded px-1.5 py-1 text-[11.5px] text-muted-foreground hover:bg-white/5 hover:text-foreground"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">{t("editor.back")}</span>
      </Link>

      <div className="mx-1 h-5 w-px bg-white/10" />

      <div className="flex min-w-0 shrink-0 items-center gap-2">
        <span className="max-w-[160px] truncate text-[12.5px] font-medium sm:max-w-[220px]">
          {project.name}
        </span>
        <span className="hidden rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-muted-foreground sm:inline">
          {t("editor.engine")}
        </span>
      </div>

      <div className="ml-1 flex shrink-0 items-center gap-0.5 sm:ml-3">
        <IconButton label={t("editor.undo")} onClick={onUndo} disabled={!canUndo}>
          <Undo2 className="h-3.5 w-3.5" />
        </IconButton>
        <IconButton label={t("editor.redo")} onClick={onRedo} disabled={!canRedo}>
          <Redo2 className="h-3.5 w-3.5" />
        </IconButton>
        <IconButton label={t("editor.split")} onClick={onSplit} disabled={!hasSelection}>
          <Scissors className="h-3.5 w-3.5" />
        </IconButton>
        <IconButton label={t("editor.delete")} onClick={onDelete} disabled={!hasSelection}>
          <Trash2 className="h-3.5 w-3.5" />
        </IconButton>
        <button
          type="button"
          onClick={() => setRipple(!ripple)}
          className={cn(
            "ml-1 rounded px-1.5 py-1 text-[10px] uppercase tracking-wide transition-colors",
            ripple ? "bg-primary/15 text-primary" : "text-muted-foreground hover:bg-white/5",
          )}
        >
          {t("editor.ripple")}
        </button>
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
        <div className="hidden items-center gap-1 md:flex">
          <button
            type="button"
            onClick={() => setZoom(Math.max(0.25, Math.round((zoom - 0.25) * 100) / 100))}
            className="rounded px-1.5 text-[12px] text-muted-foreground hover:text-foreground"
          >
            −
          </button>
          <span className="w-9 text-center text-[10.5px] text-muted-foreground mono-num">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom(Math.min(8, Math.round((zoom + 0.25) * 100) / 100))}
            className="rounded px-1.5 text-[12px] text-muted-foreground hover:text-foreground"
          >
            +
          </button>
        </div>

        <label className="relative hidden items-center sm:flex">
          <select
            value={project.aspect_ratio ?? "16:9"}
            onChange={(event) => onAspect(event.target.value)}
            className="h-7 appearance-none rounded border hairline bg-white/5 pl-2 pr-5 text-[11px] text-foreground outline-none"
          >
            {ASPECTS.map((aspect) => (
              <option key={aspect} value={aspect} className="bg-[hsl(var(--surface-2))]">
                {aspect}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-1 h-3 w-3 text-muted-foreground" />
        </label>

        <span className="hidden text-[10.5px] text-muted-foreground mono-num lg:inline">
          {formatTimecode(currentFrame, fps)}
        </span>

        <button
          type="button"
          onClick={onSave}
          className={cn(
            "rounded px-1.5 py-1 text-[10.5px] transition-colors",
            saveState === "error" ? "text-red-300" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {saveState === "saving" ? t("common.saving") : saveState === "error" ? t("toast.saveFailed") : t("common.saved")}
        </button>

        <IconButton label={playing ? t("editor.pause") : t("editor.play")} onClick={onTogglePlay}>
          {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </IconButton>

        <Button size="sm" className="h-7 gap-1.5 text-[11.5px]" onClick={onRender} disabled={renderBusy}>
          {renderBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Film className="h-3.5 w-3.5" />}
          {renderBusy ? t("editor.rendering") : t("editor.render")}
        </Button>
      </div>
    </header>
  );
}

function IconButton({ children, label, onClick, disabled }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "rounded p-1.5 text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground",
        disabled && "cursor-not-allowed opacity-35 hover:bg-transparent hover:text-muted-foreground",
      )}
    >
      {children}
    </button>
  );
}