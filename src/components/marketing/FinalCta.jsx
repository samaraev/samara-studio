import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/AuthContext";
import { useI18n } from "@/lib/i18n";
import { returnToSearch } from "@/lib/authReturnTo";
import { track } from "@/lib/marketing/analytics";

export default function FinalCta() {
  const { t } = useI18n();
  const { user } = useAuth();

  return (
    <section className="relative overflow-hidden bg-background text-foreground">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_120%_at_50%_100%,hsl(var(--primary)/0.16),transparent_70%)]" />
      <div className="relative mx-auto w-full max-w-6xl px-5 py-20 text-center sm:px-8 sm:py-28">
        <h2 className="mx-auto max-w-2xl font-editorial text-[32px] leading-[1.08] tracking-[-0.015em] sm:text-[46px]">
          {t("mk.final.title")}
        </h2>
        <p className="mx-auto mt-4 max-w-xl text-[14.5px] leading-relaxed text-muted-foreground">
          {t("mk.final.body")}
        </p>
        <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button asChild className="h-11 gap-2 px-6 text-[14px]">
            <Link
              to={user ? "/create" : "/register"}
              search={user ? undefined : returnToSearch("/create")}
              onClick={() => track("marketing_cta_click", { cta: "final_primary", location: "final" })}
            >
              {t("mk.final.cta")}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          <p className="text-[13px] text-muted-foreground">
            {t("mk.final.login")}{" "}
            <Link
              to="/login"
              onClick={() => track("marketing_login_click", { location: "final" })}
              className="text-foreground underline decoration-white/25 underline-offset-4 hover:decoration-primary"
            >
              {t("mk.final.loginCta")}
            </Link>
          </p>
        </div>
      </div>
    </section>
  );
}