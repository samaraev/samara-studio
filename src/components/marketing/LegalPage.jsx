import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import MarketingNav from "@/components/marketing/MarketingNav";
import MarketingFooter from "@/components/marketing/MarketingFooter";
import { useI18n } from "@/lib/i18n";

const CONTACT_EMAIL = "phil.samaraev@gmail.com";
const SECTIONS = [1, 2, 3, 4, 5];

// Both legal pages share one layout. The content lives in the dictionary so it exists in English and
// Russian, and it describes current practice rather than promising a policy that has not been adopted.
export default function LegalPage({ prefix }) {
  const { t } = useI18n();

  return (
    <div className="min-h-screen bg-paper text-ink">
      <MarketingNav />
      <article className="mx-auto w-full max-w-3xl px-5 py-14 sm:px-8 sm:py-20">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-[11.5px] uppercase tracking-[0.14em] text-ink-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Samara Studio
        </Link>

        <h1 className="mt-5 font-editorial text-[34px] leading-[1.08] tracking-[-0.015em] sm:text-[42px]">
          {t(`mk.legal.${prefix}.title`)}
        </h1>
        <p className="mt-4 text-[14px] leading-relaxed text-ink-muted">{t(`mk.legal.${prefix}.lead`)}</p>
        <p className="mt-3 text-[11px] uppercase tracking-[0.14em] text-ink-muted/70">
          {t("mk.legal.updated")}
        </p>

        <div className="mt-10 space-y-8">
          {SECTIONS.map((index) => (
            <section key={index}>
              <h2 className="text-[14px] font-medium">{t(`mk.legal.${prefix}.p${index}.title`)}</h2>
              <p className="mt-2 text-[13px] leading-relaxed text-ink-muted">
                {t(`mk.legal.${prefix}.p${index}.body`)}{" "}
                {index === SECTIONS.length ? (
                  <a
                    href={`mailto:${CONTACT_EMAIL}`}
                    className="text-ink underline decoration-ink-line underline-offset-4 hover:decoration-ink"
                  >
                    {CONTACT_EMAIL}
                  </a>
                ) : null}
              </p>
            </section>
          ))}
        </div>
      </article>
      <MarketingFooter />
    </div>
  );
}