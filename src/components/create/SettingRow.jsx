import { cn } from "@/lib/utils";
import HelpTip from "./HelpTip";
import SoonBadge from "./SoonBadge";

// One setting: label, optional explanation and the control itself, on a single compact line.
export default function SettingRow({ label, help, soon = false, stacked = false, children }) {
  return (
    <div className={cn("py-2", soon && "opacity-60")}>
      <div className={cn("flex gap-3", stacked ? "flex-col" : "items-center justify-between")}>
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[12.5px] text-foreground/90">{label}</span>
          <HelpTip text={help} />
          {soon ? <SoonBadge /> : null}
        </div>
        <div className={cn("shrink-0", stacked && "w-full")}>{children}</div>
      </div>
    </div>
  );
}