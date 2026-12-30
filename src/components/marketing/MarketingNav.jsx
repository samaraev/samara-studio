import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/AuthContext";
import { useI18n } from "@/lib/i18n";
import { returnToSearch } from "@/lib/authReturnTo";
import { track } from "@/lib/marketing/analytics";
import { cn } from "@/lib/utils";

const SECTIONS = [
  ["mk.nav.how", "#how"],
  ["mk.nav.benefits", "#benefits"],
  ["mk.nav.pricing", "#pricing"],
  ["mk.nav.faq", "#faq"],
];

export default function MarketingNav() {
  const { t, lang, setLang } = useI18n();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  const startTo = user ? "/dashboard" : "/register";
  const startSearch = user ? undefined : returnToSearch("/create");

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-[hsl(var(--background))]/85 backdrop-blur-xl">
      <div className="mx-auto flex w-full max-w-6xl items-center gap-4 px-5 py-3 sm:px-8">
        <Link to="/" className="flex shrink-0 items-baseline gap-2" aria-label="Samara Studio">
          <span className="text-[15px] font-semibold tracking-[0.22em] text-foreground">SAMARA</span>
          <span className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">Studio</span>
        </Link>

        <nav className="ml-4 hidden items-center gap-1 lg:flex">
          {SECTIONS.map(([key, href]) => (
            <a
              key={href}
              href={href}
              className="rounded-md px-3 py-2 text-[13px] text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {t(key)}
            </a>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <div className="hidden items-center rounded-md border border-white/10 p-0.5 sm:flex">
            {["en", "ru"].map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => {
                  setLang(code);
                  track("marketing_language_change", { lang: code, location: "nav" });
                }}
                aria-pressed={lang === code}
                className={cn(
                  "rounded px-2 py-1 text-[11px] font-medium uppercase tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                  lang === code ? "bg-white/10 text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {code}
              </button>
            ))}
          </div>

          <Link
            to="/login"
            onClick={() => track("marketing_login_click", { location: "nav" })}
            className="hidden rounded-md px-3 py-2 text-[13px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:block"
          >
            {t("mk.nav.login")}
          </Link>

          <Button asChild size="sm" className="hidden gap-1.5 sm:inline-flex">
            <Link
              to={startTo}
              search={startSearch}
              onClick={() => track("marketing_cta_click", { cta: user ? "open_workspace" : "start_editing", location: "nav" })}
            >
              {user ? t("mk.nav.workspace") : t("mk.nav.cta")}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>

          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            aria-label={t("mk.nav.menu")}
            aria-expanded={open}
            className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary lg:hidden"
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open ? (
        <div className="border-t border-white/10 bg-[hsl(var(--background))] lg:hidden">
          <div className="mx-auto w-full max-w-6xl space-y-1 px-5 py-4 sm:px-8">
            {SECTIONS.map(([key, href]) => (
              <a
                key={href}
                href={href}
                onClick={() => setOpen(false)}
                className="block rounded-md px-2 py-2.5 text-[14px] text-foreground/90 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {t(key)}
              </a>
            ))}
            <div className="flex items-center gap-2 pt-2">
              {["en", "ru"].map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    setLang(code);
                    track("marketing_language_change", { lang: code, location: "nav" });
                  }}
                  aria-pressed={lang === code}
                  className={cn(
                    "rounded border border-white/10 px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                    lang === code ? "bg-white/10 text-foreground" : "text-muted-foreground",
                  )}
                >
                  {code}
                </button>
              ))}
            </div>
            <div className="grid gap-2 pt-3">
              <Button asChild variant="outline" size="sm" className="justify-center">
                <Link to="/login" onClick={() => {
                  track("marketing_login_click", { location: "nav_mobile" });
                  setOpen(false);
                }}>
                  {t("mk.nav.login")}
                </Link>
              </Button>
              <Button asChild size="sm" className="justify-center gap-1.5">
                <Link
                  to={startTo}
                  search={startSearch}
                  onClick={() => {
                    track("marketing_cta_click", { cta: user ? "open_workspace" : "start_editing", location: "nav_mobile" });
                    setOpen(false);
                  }}
                >
                  {user ? t("mk.nav.workspace") : t("mk.nav.cta")}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </header>
  );
}