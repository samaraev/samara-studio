import { Link } from "@tanstack/react-router";
import { Film, Layers, Music, Plus, Scissors, Type } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { formatDuration } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export default function MediaPanel({
  projectId,
  media,
  timeline,
  onAdd,
  onAddText,
  onAddCaption,
  onAddTrack,
  onCutScenes,
  currentFrame,
}) {
  const { t, lang } = useI18n();
  const usedIds = new Set((timeline?.items ?? []).map((item) => item.mediaId).filter(Boolean));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-8 items-center justify-between border-b hairline px-3">
        <span className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {t("editor.media")}
        </span>
        <Link
          to="/projects/$projectId"
          params={{ projectId }}
          className="text-[10px] text-muted-foreground hover:text-foreground"
        >
          {t("project.detail.upload")}
        </Link>
      </div>

      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto scroll-thin p-2">
        {!media.length ? (
          <div className="rounded-md border border-dashed hairline p-3 text-center">
            <p className="text-[11.5px] text-foreground/70">{t("editor.empty.media")}</p>
            <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">{t("editor.empty.mediaBody")}</p>
          </div>
        ) : null}

        {media.map((asset) => {
          const Icon = asset.kind === "audio" ? Music : Film;
          const scenes = asset.scene_cuts?.length ?? 0;
          const silences = asset.silences?.length ?? 0;
          return (
            <div
              key={asset.id}
              className="group flex items-center gap-2 rounded border hairline bg-white/[0.02] p-1.5"
            >
              <div className="grid h-7 w-9 shrink-0 place-items-center rounded bg-white/5">
                <Icon className="h-3.5 w-3.5 text-white/50" strokeWidth={1.5} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11px] text-foreground/90">{asset.name}</p>
                <p className="text-[10px] text-muted-foreground mono-num">
                  {formatDuration(asset.duration_seconds, lang)}
                  {usedIds.has(asset.id) ? ` · ${t("editor.mediaUsed")}` : ""}
                </p>
                {scenes || silences ? (
                  <p className="mt-0.5 text-[9.5px] text-muted-foreground/70 mono-num">
                    {scenes ? `${scenes} ${t("editor.scenes")}` : ""}
                    {scenes && silences ? " · " : ""}
                    {silences ? `${silences} ${t("editor.silences")}` : ""}
                  </p>
                ) : null}
              </div>
              {scenes && usedIds.has(asset.id) ? (
                <button
                  type="button"
                  title={t("editor.cutAtScenes")}
                  onClick={() => onCutScenes(asset)}
                  className="rounded p-1 text-muted-foreground transition-colors hover:bg-primary/15 hover:text-primary"
                >
                  <Scissors className="h-3.5 w-3.5" />
                </button>
              ) : null}
              <button
                type="button"
                title={t("editor.addToTimeline")}
                onClick={() => onAdd(asset)}
                className={cn(
                  "rounded p-1 text-muted-foreground transition-colors hover:bg-primary/15 hover:text-primary",
                )}
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      <div className="space-y-1 border-t hairline p-2">
        <button
          type="button"
          onClick={() => onAddText(currentFrame)}
          className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[11px] text-muted-foreground hover:bg-white/5 hover:text-foreground"
        >
          <Type className="h-3.5 w-3.5" /> {t("text.role.title")}
        </button>
        <button
          type="button"
          onClick={onAddCaption}
          className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[11px] text-muted-foreground hover:bg-white/5 hover:text-foreground"
        >
          <Type className="h-3.5 w-3.5" /> {t("text.role.caption")}
        </button>
        <button
          type="button"
          onClick={() => onAddTrack("video")}
          className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[11px] text-muted-foreground hover:bg-white/5 hover:text-foreground"
        >
          <Layers className="h-3.5 w-3.5" /> {t("editor.addVideoTrack")}
        </button>
        <button
          type="button"
          onClick={() => onAddTrack("audio")}
          className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[11px] text-muted-foreground hover:bg-white/5 hover:text-foreground"
        >
          <Layers className="h-3.5 w-3.5" /> {t("editor.addAudioTrack")}
        </button>
      </div>
    </div>
  );
}