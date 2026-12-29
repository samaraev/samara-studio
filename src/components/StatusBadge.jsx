import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const TONE = {
  queued: "bg-white/8 text-white/70 ring-white/12",
  draft: "bg-white/8 text-white/70 ring-white/12",
  downloading: "bg-sky-400/10 text-sky-300 ring-sky-400/20",
  analysing: "bg-sky-400/10 text-sky-300 ring-sky-400/20",
  rendering: "bg-primary/12 text-primary ring-primary/25",
  uploading: "bg-sky-400/10 text-sky-300 ring-sky-400/20",
  cleaning: "bg-white/8 text-white/60 ring-white/12",
  ready: "bg-emerald-400/10 text-emerald-300 ring-emerald-400/20",
  completed: "bg-emerald-400/10 text-emerald-300 ring-emerald-400/20",
  failed: "bg-red-500/10 text-red-300 ring-red-500/25",
  cancelled: "bg-white/8 text-white/50 ring-white/12",
  submitted: "bg-amber-400/10 text-amber-300 ring-amber-400/20",
  in_progress: "bg-sky-400/10 text-sky-300 ring-sky-400/20",
  applied: "bg-emerald-400/10 text-emerald-300 ring-emerald-400/20",
  rejected: "bg-red-500/10 text-red-300 ring-red-500/25",
  awaiting_review: "bg-amber-400/10 text-amber-300 ring-amber-400/20",
  approved: "bg-emerald-400/10 text-emerald-300 ring-emerald-400/20",
  superseded: "bg-white/8 text-white/50 ring-white/12",
  unread: "bg-primary/12 text-primary ring-primary/25",
  read: "bg-white/8 text-white/50 ring-white/12",
};

const LIVE = new Set(["downloading", "analysing", "rendering", "uploading", "cleaning"]);

export default function StatusBadge({ status, label, className }) {
  const { t } = useI18n();
  const text = label ?? t(`status.${status}`) ?? status;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset",
        TONE[status] ?? TONE.draft,
        className,
      )}
    >
      <span
        className={cn(
          "h-1.5 w-1.5 rounded-full bg-current",
          LIVE.has(status) && "animate-pulse",
        )}
      />
      {text}
    </span>
  );
}