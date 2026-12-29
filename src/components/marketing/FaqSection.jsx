import { Plus } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import Section from "./Section";

const ITEMS = Array.from({ length: 10 }, (_, index) => index + 1);

export default function FaqSection() {
  const { t } = useI18n();

  return (
    <Section id="faq" eyebrow={t("mk.nav.faq")} title={t("mk.faq.title")} lead={t("mk.faq.lead")}>
      <div className="mt-8 max-w-3xl border-t border-ink-line">
        {ITEMS.map((index) => (
          <details key={index} className="group border-b border-ink-line py-4 [&[open]_.faq-plus]:rotate-45">
            <summary className="flex cursor-pointer list-none items-start justify-between gap-4 [&::-webkit-details-marker]:hidden">
              <span className="text-[14.5px] font-medium leading-snug text-ink">{t(`mk.faq.q${index}`)}</span>
              <Plus className="faq-plus mt-0.5 h-4 w-4 shrink-0 text-ink-muted transition-transform duration-200" />
            </summary>
            <p className="mt-2.5 max-w-2xl text-[13px] leading-relaxed text-ink-muted">{t(`mk.faq.a${index}`)}</p>
          </details>
        ))}
      </div>
    </Section>
  );
}