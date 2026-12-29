import { Link } from "@tanstack/react-router";
import { ArrowRight, Check, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/AuthContext";
import { useI18n } from "@/lib/i18n";
import { returnToSearch } from "@/lib/authReturnTo";
import { track } from "@/lib/marketing/analytics";
import EditorPreview from "./EditorPreview";

export default function Hero() {
  const { t } = useI18n();
  const { user } = useAuth();
  const startTo = user ? "/create" : "/register";
  const startSearch = user ? undefined : returnToSearch("/create");

  return (
    <section className="relative overflow-hidden bg-background text-foreground">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(70%_100%_at_50%_0%,hsl(var(--primary)/0.14),transparent_70%)]" />
      <div className="relative mx-auto grid w-full max-w-6xl items-center gap-12 px-5 pb-14 pt-12 sm:px-8 sm:pb-20 sm:pt-16 lg:grid-cols-[1.02fr_1fr] lg:gap-16">
        <div className="rise">
          <h1 className="font-editorial text-[40px] leading-[1.0] tracking-[-0.02em] sm:text-[58px] lg:text-[66px]">
            <span className="block">{t("mk.hero.line1")}</span>
            <span className="block italic text-primary">{t("mk.hero.line2")}</span>
            <span className="block">{t("mk.hero.line3")}</span>
          </h1>

          <p className="mt-5 max-w-xl text-[14.5px] leading-relaxed text-muted-foreground sm:text-[15.5px]">
            {t("mk.hero.body")}
          </p>

          <div className="mt-7 flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <Button asChild className="h-11 gap-2 px-6 text-[14px]">
              <Link
                to={startTo}
                search={startSearch}
                onClick={() => track("marketing_cta_click", { cta: "hero_primary", location: "hero" })}
              >
                {t("mk.hero.cta")}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              className="h-11 border-white/15 px-6 text-[14px] text-foreground hover:bg-white/5"
            >
              <a
                href="#how"
                onClick={() => track("marketing_cta_click", { cta: "hero_secondary", location: "hero" })}
              >
                {t("mk.hero.secondary")}
              </a>
            </Button>
          </div>

          <p className="mt-4 flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
            <Check className="h-3.5 w-3.5 text-primary" strokeWidth={2.5} />
            {t("mk.hero.reassure")}
          </p>

          <p className="mt-6 flex max-w-md items-start gap-2 border-t border-white/10 pt-4 text-[11.5px] leading-relaxed text-muted-foreground/80">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground/70" />
            {t("mk.hero.privacy")}
          </p>
        </div>

        <div className="lg:pl-2">
          <EditorPreview />
          <p className="mt-3 text-center text-[10px] uppercase tracking-[0.18em] text-muted-foreground/50 lg:text-right">
            {t("mk.preview.label")}
          </p>
        </div>
      </div>
    </section>
  );
}