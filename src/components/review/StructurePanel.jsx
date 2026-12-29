import { RotateCcw, Scissors } from "lucide-react";
import { Button } from "@/components/ui/button";
import { range } from "./format";

export default function StructurePanel({ proposal, t, onRestore }) {
  const segments = proposal?.segments ?? [];
  const removed = proposal?.removed ?? [];
  const restoreSupported = proposal?.capabilities?.restore === true;

  return (
    <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Scissors className="h-3.5 w-3.5 text-muted-foreground" />
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            {t("review.structure.title")}
          </h2>
        </div>
        <div className="flex gap-2 text-[10.5px] text-muted-foreground mono-num">
          <span>{t("review.structure.kept", { n: segments.length })}</span>
          <span>·</span>
          <span>{t("review.structure.removed", { n: removed.length })}</span>
        </div>
      </div>

      {segments.length ? (
        <ol className="space-y-1">
          {segments.map((segment) => (
            <li
              key={segment.id}
              className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded border hairline bg-white/[0.02] px-2 py-1.5"
            >
              <span className="w-5 shrink-0 text-[10px] text-muted-foreground mono-num">{segment.index + 1}</span>
              <span className="shrink-0 text-[10.5px] text-foreground/80 mono-num">{range(segment.start, segment.end)}</span>
              <span className="min-w-0 flex-1 truncate text-[11.5px]">
                {segment.text || segment.source_label || "—"}
              </span>
              {segment.reason ? (
                <span className="w-full pl-7 text-[10px] leading-relaxed text-muted-foreground">{segment.reason}</span>
              ) : null}
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-[11.5px] text-muted-foreground">{t("review.structure.empty")}</p>
      )}

      <div className="mt-3">
        {removed.length ? (
          <ul className="space-y-1">
            {removed.map((section) => (
              <li key={section.id} className="rounded border border-red-500/20 bg-red-500/[0.05] px-2 py-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10.5px] text-muted-foreground mono-num">{range(section.start, section.end)}</span>
                  <span className="min-w-0 flex-1 truncate text-[11.5px] text-foreground/80">
                    {section.source_label || section.reason || "—"}
                  </span>
                  {section.restorable && restoreSupported ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-2 text-[10.5px]"
                      onClick={() => onRestore(section)}
                    >
                      <RotateCcw className="h-3 w-3" /> {t("review.structure.restore")}
                    </Button>
                  ) : null}
                </div>
                <p className="mt-0.5 text-[10px] leading-relaxed text-muted-foreground">
                  {section.reason || t("review.structure.noReason")}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[10.5px] leading-relaxed text-muted-foreground">{t("review.structure.pending")}</p>
        )}
      </div>
    </section>
  );
}