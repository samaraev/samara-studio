import { Play, Sparkles } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

// The hero visual. It is a drawn product interface, not stock imagery: the point is to show an edit
// being assembled — a preview frame, a real multi-track timeline, selected moments and removed pauses.
function Clip({ width, tone = "video", removed = false, children }) {
  return (
    <div
      style={{ width: `${width}%` }}
      className={cn(
        "relative h-5 shrink-0 overflow-hidden rounded-[3px]",
        removed
          ? "border border-dashed border-red-300/40 bg-red-400/10"
          : tone === "video"
            ? "bg-[linear-gradient(90deg,hsl(220_18%_34%),hsl(220_16%_42%))]"
            : tone === "audio"
              ? "bg-[linear-gradient(90deg,hsl(170_20%_28%),hsl(170_18%_36%))]"
              : "bg-[linear-gradient(90deg,hsl(32_45%_38%),hsl(32_40%_46%))]",
      )}
    >
      {removed ? (
        <span className="absolute inset-0 grid place-items-center text-[9px] text-red-200/70">×</span>
      ) : (
        <span className="absolute inset-y-0 left-1 flex items-center text-[8px] font-medium text-white/45">
          {children}
        </span>
      )}
    </div>
  );
}

function Track({ label, children }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-7 shrink-0 text-[8px] uppercase tracking-[0.12em] text-white/30">{label}</span>
      <div className="flex flex-1 gap-1">{children}</div>
    </div>
  );
}

export default function EditorPreview() {
  const { t } = useI18n();

  return (
    <div className="relative">
      <div className="rounded-2xl border border-white/10 bg-[hsl(var(--surface-1))] p-2 shadow-[0_40px_90px_-30px_rgba(0,0,0,0.9)]">
        <div className="flex items-center justify-between px-1.5 py-1">
          <div className="flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-white/15" />
            <span className="h-1.5 w-1.5 rounded-full bg-white/15" />
            <span className="h-1.5 w-1.5 rounded-full bg-white/15" />
          </div>
          <span className="text-[9px] uppercase tracking-[0.2em] text-white/35">Samara Studio</span>
          <span className="mono-num text-[9px] text-white/40">01:38</span>
        </div>

        <div className="relative aspect-video overflow-hidden rounded-xl bg-[radial-gradient(120%_120%_at_15%_0%,hsl(28_42%_24%)_0%,hsl(240_8%_8%)_65%)]">
          <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent_45%,rgba(0,0,0,0.55)_100%)]" />
          <div className="absolute left-3 top-3 rounded border border-white/15 bg-black/30 px-1.5 py-0.5 text-[8px] uppercase tracking-[0.14em] text-white/60">
            9:16
          </div>
          <div className="absolute inset-0 grid place-items-center">
            <span className="grid h-11 w-11 place-items-center rounded-full border border-white/20 bg-white/10 backdrop-blur-sm">
              <Play className="h-4 w-4 translate-x-[1px] fill-white/90 text-white/90" />
            </span>
          </div>
          <div className="absolute inset-x-0 bottom-3 flex justify-center px-6">
            <span className="rounded bg-black/55 px-2 py-1 text-center text-[10px] font-medium leading-tight text-white/90">
              {t("mk.preview.caption")}
            </span>
          </div>
          <div className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-white/10">
            <div className="h-full w-[38%] rounded-full bg-primary" />
          </div>
        </div>

        <div className="mt-2 rounded-xl border border-white/5 bg-[hsl(var(--surface-0))] p-2">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[8px] uppercase tracking-[0.16em] text-white/25">{t("mk.preview.duration")}</span>
            <span className="mono-num text-[8px] text-white/25">30 fps</span>
          </div>
          <div className="mb-1 flex gap-[3px] px-9">
            {Array.from({ length: 28 }).map((_, index) => (
              <span
                key={index}
                className={cn("w-px", index % 7 === 0 ? "h-2 bg-white/20" : "h-1 bg-white/10")}
              />
            ))}
          </div>
          <div className="space-y-1">
            <Track label={t("mk.preview.video")}>
              <Clip width={16} />
              <Clip width={9} removed />
              <Clip width={22} />
              <Clip width={12} removed />
              <Clip width={18} />
            </Track>
            <Track label={t("mk.preview.audio")}>
              <Clip width={34} tone="audio" />
              <Clip width={14} removed />
              <Clip width={30} tone="audio" />
            </Track>
            <Track label={t("mk.preview.text")}>
              <Clip width={20} tone="text" />
              <Clip width={24} tone="text" />
            </Track>
          </div>
        </div>
      </div>

      <div className="pointer-events-none absolute -left-3 top-1/3 hidden rounded-lg border border-white/10 bg-[hsl(var(--surface-2))]/95 px-2.5 py-1.5 shadow-xl backdrop-blur-sm sm:block">
        <span className="flex items-center gap-1.5 text-[10px] text-foreground/85">
          <Sparkles className="h-3 w-3 text-primary" />
          {t("mk.preview.moments")}
        </span>
      </div>

      <div className="pointer-events-none absolute -right-2 bottom-16 hidden rounded-lg border border-red-300/20 bg-[hsl(var(--surface-2))]/95 px-2.5 py-1.5 shadow-xl backdrop-blur-sm sm:block">
        <span className="text-[10px] text-red-200/80">{t("mk.preview.removed")}</span>
      </div>
    </div>
  );
}