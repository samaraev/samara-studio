import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import SoonBadge from "./SoonBadge";

// Visual examples of caption looks, plus the palette and position the customer will be able to
// choose once the engine applies styling. Everything here is read-only and labelled as planned, so
// no one expects a look to be burned into the video today.
const LOOKS = [
  { id: "bold-pop", label: "BOLD", className: "font-bold uppercase tracking-tight" },
  { id: "clean", label: "Clean", className: "font-medium" },
  { id: "highlight", label: "Highlight", className: "font-semibold" },
  { id: "cinematic", label: "Cinema", className: "font-light uppercase tracking-[0.22em]" },
];

const PALETTE = ["#ffffff", "#ffd479", "#9be7c4", "#ff9ba8", "#111111"];
const POSITIONS = ["bottom", "center", "top"];

export default function CaptionLook({ captions }) {
  const { t } = useI18n();
  return (
    <div className="mt-1 rounded-lg border border-dashed border-[hsl(var(--border))] p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">
          {t("flow.captions.look")}
        </span>
        <SoonBadge />
      </div>

      <div className="scroll-thin mt-2 flex gap-1.5 overflow-x-auto pb-1">
        {LOOKS.map((look) => {
          const active = captions?.style === look.id;
          return (
            <div
              key={look.id}
              aria-hidden="true"
              className={cn(
                "relative h-24 w-16 shrink-0 overflow-hidden rounded-lg border bg-gradient-to-b from-white/[0.06] to-black/40",
                active ? "border-primary/60" : "border-[hsl(var(--border))]",
              )}
            >
              <span className="absolute inset-x-0 bottom-2 flex justify-center px-1">
                {look.id === "highlight" ? (
                  <span className="rounded-sm bg-primary/90 px-1 text-[8px] font-semibold leading-tight text-black">
                    {look.label}
                  </span>
                ) : (
                  <span
                    className={cn("text-[8px] leading-tight text-white", look.className)}
                    style={look.id === "bold-pop" ? { textShadow: "0 1px 2px rgba(0,0,0,0.9)" } : undefined}
                  >
                    {look.label}
                  </span>
                )}
              </span>
            </div>
          );
        })}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1" aria-hidden="true">
          {PALETTE.map((color) => (
            <span
              key={color}
              className={cn(
                "h-4 w-4 rounded-full border",
                captions?.color?.toLowerCase() === color ? "border-primary/80" : "border-white/15",
              )}
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
        <span className="text-[10px] text-muted-foreground">{t("flow.captions.color")}</span>
        <div className="ml-auto flex items-center gap-1" aria-hidden="true">
          {POSITIONS.map((position) => (
            <span
              key={position}
              className={cn(
                "rounded-full border px-2 py-0.5 text-[10px]",
                captions?.position === position
                  ? "border-primary/60 text-foreground"
                  : "border-[hsl(var(--border))] text-muted-foreground",
              )}
            >
              {t(`flow.position.${position}`)}
            </span>
          ))}
        </div>
      </div>

      <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">{t("flow.captions.lookNote")}</p>
    </div>
  );
}