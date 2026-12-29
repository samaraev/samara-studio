import { useI18n } from "@/lib/i18n";

// Marks a preference the local engine does not apply yet. Shown next to the control, never
// silently ignored.
export default function SoonBadge() {
  const { t } = useI18n();
  return (
    <span className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-1.5 py-[1px] text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
      {t("flow.badge.planned")}
    </span>
  );
}