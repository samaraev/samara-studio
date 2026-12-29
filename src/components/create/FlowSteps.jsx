import { Check } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const STEPS = ["flow.step.footage", "flow.step.preferences", "flow.step.processing"];

// Three words instead of a wizard: the customer always sees where they are.
export default function FlowSteps({ active }) {
  const { t } = useI18n();
  return (
    <ol className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-muted-foreground">
      {STEPS.map((key, index) => (
        <li key={key} className="flex items-center gap-1.5">
          <span
            className={cn(
              "grid h-4 w-4 place-items-center rounded-full border text-[9px] mono-num",
              index < active
                ? "border-emerald-400/50 bg-emerald-400/10 text-emerald-300"
                : index === active
                  ? "border-primary/70 bg-primary/15 text-foreground"
                  : "border-[hsl(var(--border))]",
            )}
          >
            {index < active ? <Check className="h-2.5 w-2.5" /> : index + 1}
          </span>
          <span className={cn(index === active && "text-foreground")}>{t(key)}</span>
        </li>
      ))}
    </ol>
  );
}