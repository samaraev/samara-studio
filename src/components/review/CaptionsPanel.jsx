import { Captions, PencilLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { range } from "./format";

export default function CaptionsPanel({ proposal, t, onCorrect }) {
  const captions = proposal?.captions ?? [];
  const wordTiming = proposal?.capabilities?.caption_word_timing === true;

  return (
    <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-3">
      <div className="mb-2 flex items-center gap-1.5">
        <Captions className="h-3.5 w-3.5 text-muted-foreground" />
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {t("review.captions.title")}
        </h2>
      </div>

      {captions.length ? (
        <>
          <p className="mb-1.5 text-[10px] text-muted-foreground">
            {wordTiming ? t("review.captions.words") : t("review.captions.noWords")}
          </p>
          <ul className="scroll-thin max-h-[260px] space-y-1 overflow-y-auto pr-1">
            {captions.map((caption) => (
              <li key={caption.id} className="rounded border hairline bg-white/[0.02] px-2 py-1.5">
                <div className="flex items-start gap-2">
                  <span className="shrink-0 pt-0.5 text-[10px] text-muted-foreground mono-num">
                    {range(caption.start, caption.end)}
                  </span>
                  <span className="min-w-0 flex-1 text-[11.5px] leading-relaxed">{caption.text}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 shrink-0 px-1.5"
                    title={t("review.captions.correct")}
                    onClick={() => onCorrect(caption)}
                  >
                    <PencilLine className="h-3 w-3" />
                  </Button>
                </div>
                {caption.words.length ? (
                  <p className="mt-0.5 pl-1 text-[9.5px] text-muted-foreground mono-num">
                    {caption.words.length} words · {caption.words[0]?.start?.toFixed(2)}s →{" "}
                    {caption.words[caption.words.length - 1]?.end?.toFixed(2)}s
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="text-[11.5px] leading-relaxed text-muted-foreground">{t("review.captions.empty")}</p>
      )}
    </section>
  );
}