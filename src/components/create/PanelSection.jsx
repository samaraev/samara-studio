import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import SoonBadge from "./SoonBadge";

// A rounded settings group. Core groups open by default; secondary groups stay closed so the panel
// never shows every option at once.
export default function PanelSection({ title, soon = false, defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="overflow-hidden rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--surface-2))]/70">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left"
      >
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform",
            !open && "-rotate-90",
          )}
        />
        <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium">{title}</span>
        {soon ? <SoonBadge /> : null}
      </button>
      {open ? <div className="border-t hairline px-3.5 py-1">{children}</div> : null}
    </section>
  );
}