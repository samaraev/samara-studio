import { Film, Play, Redo2, Undo2 } from "lucide-react";
import { useI18n } from "@/lib/i18n";

const TRACKS = [
  { key: "video", widths: [23, 16, 29, 18] },
  { key: "audio", widths: [38, 21, 28] },
  { key: "text", widths: [20, 32, 18] },
];

export default function EditorPreview() {
  const { t } = useI18n();

  return (
    <div
      role="img"
      aria-label={t("mk.preview.aria")}
      className="overflow-hidden rounded-xl border border-white/10 bg-[hsl(var(--surface-1))] p-2 shadow-[0_35px_80px_-28px_rgba(0,0,0,0.8)] sm:rounded-2xl sm:p-3"
    >
      <div className="flex h-8 items-center gap-2 border-b border-white/5 px-1 pb-2">
        <div className="flex items-center gap-1">
          <span className="h-1.5 w-1.5 rounded-full bg-white/20" />
          <span className="h-1.5 w-1.5 rounded-full bg-white/20" />
          <span className="h-1.5 w-1.5 rounded-full bg-white/20" />
        </div>
        <span className="ml-1 text-[9px] font-medium tracking-wide text-white/60">SAMARA STUDIO</span>
        <div className="ml-auto flex items-center gap-1 text-white/40">
          <Undo2 className="h-3 w-3" aria-hidden="true" />
          <Redo2 className="h-3 w-3" aria-hidden="true" />
        </div>
      </div>

      <div className="grid gap-2 pt-2 sm:grid-cols-[0.62fr_1.3fr_0.62fr]">
        <div className="hidden rounded-lg border border-white/5 bg-[hsl(var(--surface-0))] p-2 sm:block">
          <p className="text-[8px] uppercase tracking-[0.14em] text-white/35">{t("mk.preview.media")}</p>
          <div className="mt-2 grid grid-cols-2 gap-1">
            {[0, 1, 2, 3].map((item) => (
              <span
                key={item}
                className="aspect-video rounded-sm border border-white/5 bg-[linear-gradient(145deg,hsl(220_12%_19%),hsl(32_22%_28%))]"
              />
            ))}
          </div>
          <div className="mt-2 space-y-1">
            <span className="block h-1 w-4/5 rounded bg-white/10" />
            <span className="block h-1 w-3/5 rounded bg-white/10" />
          </div>
        </div>

        <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-lg border border-white/5 bg-[#111217]">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_72%_22%,rgba(211,158,103,0.58),transparent_18%),linear-gradient(180deg,#38333a_0%,#18181d_52%,#111217_53%)]" />
          <div className="absolute inset-x-0 bottom-0 h-[34%] bg-[linear-gradient(180deg,transparent,rgba(0,0,0,0.65))]" />
          <div className="absolute bottom-0 left-[8%] h-[45%] w-[30%] rounded-t-full bg-[#19191d] opacity-90" />
          <div className="absolute bottom-0 right-[11%] h-[31%] w-[43%] rounded-t-[45%] bg-[#26252a] opacity-90" />
          <span className="relative grid h-10 w-10 place-items-center rounded-full border border-white/25 bg-black/25 text-white/90 backdrop-blur-sm">
            <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden="true" />
          </span>
          <Film className="absolute bottom-2 left-2 h-3 w-3 text-white/45" aria-hidden="true" />
        </div>

        <div className="hidden rounded-lg border border-white/5 bg-[hsl(var(--surface-0))] p-2 sm:block">
          <p className="text-[8px] uppercase tracking-[0.14em] text-white/35">{t("mk.preview.inspector")}</p>
          <div className="mt-3 space-y-2.5">
            {[0, 1, 2].map((item) => (
              <div key={item}>
                <span className="mb-1 block h-1 w-2/5 rounded bg-white/10" />
                <span className="block h-4 rounded border border-white/10 bg-white/[0.025]" />
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-2 rounded-lg border border-white/5 bg-[hsl(var(--surface-0))] p-2">
        <div className="mb-2 flex items-center justify-between text-[8px] uppercase tracking-[0.14em] text-white/35">
          <span>{t("mk.preview.timeline")}</span>
          <span className="h-1.5 w-1.5 rounded-full bg-primary" />
        </div>
        <div className="mb-1 flex items-center gap-[5%] pl-[28%]">
          {Array.from({ length: 10 }).map((_, index) => (
            <span key={index} className="h-1.5 w-px bg-white/20" />
          ))}
        </div>
        <div className="space-y-1.5">
          {TRACKS.map(({ key, widths }, trackIndex) => (
            <div key={key} className="flex items-center gap-1.5">
              <span className="w-[25%] truncate text-[7px] uppercase tracking-wide text-white/40">
                {t(`mk.preview.${key}`)}
              </span>
              <div className="flex h-5 min-w-0 flex-1 gap-0.5 overflow-hidden">
                {widths.map((width, index) => (
                  <span
                    key={index}
                    style={{ width: `${width}%` }}
                    className={`shrink-0 rounded-[2px] ${
                      trackIndex === 0
                        ? "bg-[linear-gradient(90deg,hsl(220_18%_33%),hsl(220_16%_43%))]"
                        : trackIndex === 1
                          ? "bg-[linear-gradient(90deg,hsl(170_20%_28%),hsl(170_18%_37%))]"
                          : "bg-[linear-gradient(90deg,hsl(32_38%_32%),hsl(32_34%_42%))]"
                    }`}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
