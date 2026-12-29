import { cn } from "@/lib/utils";

// A compact choice control: a row of pills instead of a dropdown, so nothing hides in a menu.
export default function ChipRow({ value, options, onChange, disabled = false, size = "sm" }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((option) => {
        const active = value === option.value;
        const off = disabled || option.disabled === true;
        return (
          <button
            key={option.value}
            type="button"
            disabled={off}
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "rounded-full border transition-colors",
              size === "sm" ? "px-2.5 py-1 text-[11px]" : "px-3 py-1.5 text-[12px]",
              active
                ? "border-primary/70 bg-primary/15 text-foreground"
                : "border-[hsl(var(--border))] text-muted-foreground",
              !off && !active && "hover:border-white/25 hover:text-foreground",
              off && "cursor-not-allowed opacity-55",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}