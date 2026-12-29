import { Info } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

// A small help affordance for a setting whose effect is not obvious.
export default function HelpTip({ text }) {
  if (!text) return null;
  return (
    <TooltipProvider delayDuration={120}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={text}
            className="grid h-4 w-4 shrink-0 place-items-center rounded-full text-muted-foreground/60 transition-colors hover:text-foreground"
          >
            <Info className="h-3 w-3" strokeWidth={2} />
          </button>
        </TooltipTrigger>
        <TooltipContent
          side="top"
          className="max-w-[230px] bg-[hsl(var(--surface-3))] text-[11px] font-normal leading-relaxed text-foreground"
        >
          {text}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}