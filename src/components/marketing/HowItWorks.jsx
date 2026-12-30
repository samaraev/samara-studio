import { Check, SlidersHorizontal, Upload } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import Section from "./Section";

export default function HowItWorks() {
  const { t } = useI18n();
  const steps = [
    { key: "step1", icon: Upload },
    { key: "step2", icon: SlidersHorizontal },
    { key: "step3", icon: Check },
  ];

  return (
    <Section id="how" title={t("mk.how.title")}>
      <ol className="mt-8 grid gap-7 md:grid-cols-3 md:gap-8">
        {steps.map(({ key, icon: Icon }, index) => (
          <li key={key} className="flex gap-4 md:flex-col md:gap-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full border border-ink-line bg-paper-card text-ink">
              <Icon className="h-5 w-5" strokeWidth={1.7} aria-hidden="true" />
            </span>
            <div>
              <p className="text-[10px] font-medium uppercase tracking-[0.16em] text-ink-muted">
                {t("mk.how.step", { n: index + 1 })}
              </p>
              <h3 className="mt-1 text-[16px] font-medium">{t(`mk.how.${key}.title`)}</h3>
              <p className="mt-2 max-w-sm text-[13px] leading-relaxed text-ink-muted">
                {t(`mk.how.${key}.body`)}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}