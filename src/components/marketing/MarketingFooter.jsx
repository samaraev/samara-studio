import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const CONTACT_EMAIL = "phil.samaraev@gmail.com";

export default function MarketingFooter() {
  const { t, lang, setLang } = useI18n();

  return (
    <footer className="border-t border-white/10 bg-background text-foreground">
      <div className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <div className="flex items-baseline gap-2">
              <span className="text-[15px] font-semibold tracking-[0.22em]">SAMARA</span>
              <span className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">Studio</span>
            </div>
            <p className="mt-3 max-w-xs text-[12px] leading-relaxed text-muted-foreground">
              {t("mk.footer.desc")}
            </p>
            <div className="mt-4 flex items-center rounded-md border border-white/10 p-0.5 w-fit">
              {["en", "ru"].map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  aria-pressed={lang === code}
                  className={cn(
                    "rounded px-2 py-1 text-[11px] font-medium uppercase tracking-wider transition-colors",
                    lang === code ? "bg-white/10 text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              {t("mk.footer.product")}
            </p>
            <ul className="mt-3 space-y-2 text-[12.5px]">
              <li><a href="#how" className="text-foreground/80 hover:text-primary">{t("mk.nav.how")}</a></li>
              <li><a href="#features" className="text-foreground/80 hover:text-primary">{t("mk.nav.features")}</a></li>
              <li><a href="#pricing" className="text-foreground/80 hover:text-primary">{t("mk.nav.pricing")}</a></li>
              <li><a href="#faq" className="text-foreground/80 hover:text-primary">{t("mk.nav.faq")}</a></li>
            </ul>
          </div>

          <div>
            <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              {t("mk.footer.account")}
            </p>
            <ul className="mt-3 space-y-2 text-[12.5px]">
              <li><Link to="/login" className="text-foreground/80 hover:text-primary">{t("mk.nav.login")}</Link></li>
              <li>
                <Link to="/register" search={{ returnTo: "/create" }} className="text-foreground/80 hover:text-primary">
                  {t("mk.nav.cta")}
                </Link>
              </li>
              <li><Link to="/dashboard" className="text-foreground/80 hover:text-primary">{t("mk.nav.workspace")}</Link></li>
            </ul>
          </div>

          <div>
            <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              {t("mk.footer.legal")}
            </p>
            <ul className="mt-3 space-y-2 text-[12.5px]">
              <li><Link to="/privacy" className="text-foreground/80 hover:text-primary">{t("mk.footer.privacy")}</Link></li>
              <li><Link to="/terms" className="text-foreground/80 hover:text-primary">{t("mk.footer.terms")}</Link></li>
              <li>
                <a href={`mailto:${CONTACT_EMAIL}`} className="text-foreground/80 hover:text-primary">
                  {t("mk.footer.contact")}
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-white/10 pt-5 text-[11px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <span>{t("mk.footer.rights")}</span>
          <a href={`mailto:${CONTACT_EMAIL}`} className="hover:text-foreground">{CONTACT_EMAIL}</a>
        </div>
      </div>
    </footer>
  );
}