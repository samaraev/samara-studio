import { STAGES, stageIndex } from "@/lib/review/stage";
import { cn } from "@/lib/utils";

// The twelve contract stages, shown as a compact strip. Anything past the current stage is
// dimmed, never claimed as done.
export default function ReviewStageBar({ stage, t }) {
  const current = stageIndex(stage);
  return (
    <div className="scroll-thin -mx-1 overflow-x-auto">
      <ol className="flex min-w-max items-center gap-1 px-1 py-1">
        {STAGES.map((name, index) => {
          const done = index < current;
          const active = index === current;
          return (
            <li key={name} className="flex items-center gap-1">
              <span
                className={cn(
                  "rounded px-2 py-1 text-[10px] whitespace-nowrap",
                  active && "bg-primary/15 text-primary",
                  done && "text-foreground/70",
                  !active && !done && "text-muted-foreground/60",
                )}
              >
                {t(`review.stage.${name}`)}
              </span>
              {index < STAGES.length - 1 ? (
                <span className={cn("h-px w-3", done ? "bg-primary/40" : "bg-border")} />
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}