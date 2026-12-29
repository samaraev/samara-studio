import { Check } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import Section from "./Section";

// An illustrative timeline pair. Deliberately labelled as a demonstration, because there is no
// customer project to show and inventing one would be dishonest.
function Timeline({ removed = false, dense = false }) {
  const widths = removed
    ? [12, 9, 16, 7, 18, 11, 14]
    : [16, 6, 12, 5, 16, 7, 13, 6, 15, 8, 12, 5, 14, 7, 11, 6];
  return (
    <div className="flex h-9 items-stretch gap-[3px]">
      {widths.map((width, index) => {
        const isGap = !removed && index % 4 === 1;
        return (
          <span
            key={index}
            style={{ width: `${width}%` }}
            className={cn(
              "rounded-[3px]",
              isGap
                ? "border border-dashed border-red-300/60 bg-red-50"
                : dense
                  ? "bg-[linear-gradient(160deg,hsl(240_8%_22%),hsl(240_8%_30%))]"
                  : "bg-[linear-gradient(160deg,hsl(32_45%_62%),hsl(28_40%_70%))]",
            )}
          />
        );
      })}
    </div>
  );
}

export default function BeforeAfter() {
  const { t } = useI18n();
  const changes = ["c1", "c2", "c3", "c4"];

  return (
    <Section id="before-after" eyebrow={t("mk.before.eyebrow")} title={t("mk.before.title")} lead={t("mk.before.lead")}>
      <div className="mt-10 grid gap-4 lg:grid-cols-[1fr_1fr_0.9fr]">
        <div className="rounded-xl border border-ink-line bg-paper-card p-4">
          <div className="flex items-baseline justify-between">
            <span className="text-[11px] uppercase tracking-[0.16em] text-ink-muted">
              {t("mk.before.original")}
            </span>
            <span className="mono-num text-[10px] text-ink-muted">4:12</span>
          </div>
          <div className="mt-3">
            <Timeline />
          </div>
          <p className="mt-3 text-[11px] text-ink-muted">{t("mk.before.originalMeta")}</p>
        </div>

        <div className="rounded-xl border border-ink-line bg-paper-card p-4">
          <div className="flex items-baseline justify-between">
            <span className="text-[11px] uppercase tracking-[0.16em] text-ink-muted">
              {t("mk.before.edited")}
            </span>
            <span className="mono-num text-[10px] text-ink-muted">1:38</span>
          </div>
          <div className="mt-3">
            <Timeline removed dense />
          </div>
          <p className="mt-3 text-[11px] text-ink-muted">{t("mk.before.editedMeta")}</p>
        </div>

        <div className="rounded-xl border border-ink-line bg-paper p-4">
          <p className="text-[11px] uppercase tracking-[0.16em] text-ink-muted">
            {t("mk.before.changesTitle")}
          </p>
          <ul className="mt-3 space-y-2">
            {changes.map((key) => (
              <li key={key} className="flex items-start gap-2 text-[12.5px] leading-snug text-ink">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" strokeWidth={2.5} />
                {t(`mk.before.${key}`)}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <p className="mt-4 text-[11px] leading-relaxed text-ink-muted">{t("mk.before.disclaimer")}</p>
    </Section>
  );
}