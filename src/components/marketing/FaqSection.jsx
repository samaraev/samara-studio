import { Link } from "@tanstack/react-router";
import { ArrowRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/AuthContext";
import { useI18n } from "@/lib/i18n";
import { returnToSearch } from "@/lib/authReturnTo";
import { track } from "@/lib/marketing/analytics";
import Section from "./Section";

const ITEMS = Array.from({ length: 4 }, (_, index) => index + 1);

export default function FaqSection() {
  const { t } = useI18n();
  const { user } = useAuth();
  const startTo = user ? "/dashboard" : "/register";
  const startSearch = user ? undefined : returnToSearch("/create");

  return (
    <Section id="faq" title={t("mk.faq.title")}>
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
      <div className="mt-12 flex flex-col items-start justify-between gap-6 border-t border-ink-line pt-8 sm:flex-row sm:items-center">
        <div>
          <h3 className="font-editorial text-[30px] leading-tight tracking-[-0.01em] sm:text-[36px]">
            {t("mk.final.title")}
          </h3>
          <p className="mt-2 max-w-xl text-[13.5px] leading-relaxed text-ink-muted">{t("mk.final.body")}</p>
        </div>
        <Button asChild className="h-11 shrink-0 gap-2 bg-ink px-6 text-paper hover:bg-ink/90">
          <Link
            to={startTo}
            search={startSearch}
            onClick={() => track("marketing_cta_click", { cta: user ? "open_workspace" : "final_primary", location: "final" })}
          >
            {user ? t("mk.nav.workspace") : t("mk.final.cta")}
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
      </div>
    </Section>
  );
}