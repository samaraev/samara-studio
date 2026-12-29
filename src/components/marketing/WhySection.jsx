import { useI18n } from "@/lib/i18n";
import Section from "./Section";

const POINTS = ["p1", "p2", "p3", "p4", "p5", "p6"];

export default function WhySection() {
  const { t } = useI18n();

  return (
    <Section tone="dark" eyebrow={t("mk.why.eyebrow")} title={t("mk.why.title")} lead={t("mk.why.lead")}>
      <div className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
        {POINTS.map((key, index) => (
          <div key={key} className="border-t border-white/10 pt-4">
            <span className="mono-num text-[10px] text-primary/70">{String(index + 1).padStart(2, "0")}</span>
            <h3 className="mt-1.5 text-[14.5px] font-medium">{t(`mk.why.${key}.title`)}</h3>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">{t(`mk.why.${key}.body`)}</p>
          </div>
        ))}
      </div>
    </Section>
  );
}