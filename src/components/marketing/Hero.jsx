import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/AuthContext";
import { useI18n } from "@/lib/i18n";
import { returnToSearch } from "@/lib/authReturnTo";
import { track } from "@/lib/marketing/analytics";
import EditorPreview from "./EditorPreview";

export default function Hero() {
  const { t } = useI18n();
  const { user } = useAuth();
  const startTo = user ? "/dashboard" : "/register";
  const startSearch = user ? undefined : returnToSearch("/create");

  return (
    <section className="relative overflow-hidden bg-background text-foreground">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(70%_100%_at_50%_0%,hsl(var(--primary)/0.12),transparent_70%)]" />
      <div className="relative mx-auto grid w-full max-w-6xl items-center gap-10 px-5 pb-12 pt-10 sm:px-8 sm:pb-16 sm:pt-14 lg:min-h-[650px] lg:grid-cols-[1fr_1fr] lg:gap-12">
        <div className="rise">
          <h1 className="max-w-[640px] font-editorial text-[40px] leading-[1.04] tracking-[-0.02em] sm:text-[54px] lg:text-[58px]">
            <span className="block">{t("mk.hero.line1")}</span>
            <span className="block italic text-primary">{t("mk.hero.line2")}</span>
            <span className="mt-1 block text-[0.78em] leading-[1.12]">{t("mk.hero.line3")}</span>
          </h1>

          <p className="mt-5 max-w-xl text-[14px] leading-relaxed text-muted-foreground sm:text-[15px]">
            {t("mk.hero.body")}
          </p>

          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <Button asChild className="h-11 gap-2 px-6 text-[14px]">
              <Link
                to={startTo}
                search={startSearch}
                onClick={() => track("marketing_cta_click", { cta: user ? "open_workspace" : "hero_primary", location: "hero" })}
              >
                {user ? t("mk.nav.workspace") : t("mk.hero.cta")}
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
        </div>

        <div className="lg:pl-2">
          <EditorPreview />
          <p className="mt-3 text-center text-[10px] uppercase tracking-[0.18em] text-muted-foreground/55 lg:text-right">
            {t("mk.preview.label")}
          </p>
        </div>
      </div>
    </section>
  );
}