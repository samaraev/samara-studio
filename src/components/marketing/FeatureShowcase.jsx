import { CheckCircle2, SlidersHorizontal, Sparkles } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import Section from "./Section";

const BENEFITS = [
  { key: "workflow", icon: Sparkles },
  { key: "preferences", icon: SlidersHorizontal },
  { key: "review", icon: CheckCircle2 },
];

export default function FeatureShowcase() {
  const { t } = useI18n();

  return (
    <Section id="benefits" title={t("mk.benefits.title")}>
      <div className="mt-8 grid gap-3 md:grid-cols-3">
        {BENEFITS.map(({ key, icon: Icon }) => (
          <article key={key} className="border-t border-ink-line py-5 md:py-6">
            <Icon className="h-5 w-5 text-primary" strokeWidth={1.7} aria-hidden="true" />
            <h3 className="mt-4 text-[16px] font-medium">{t(`mk.benefits.${key}.title`)}</h3>
            <p className="mt-2 max-w-sm text-[13px] leading-relaxed text-ink-muted">
              {t(`mk.benefits.${key}.body`)}
            </p>
          </article>
        ))}
      </div>
    </Section>
  );
}