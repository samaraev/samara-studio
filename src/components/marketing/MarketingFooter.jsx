import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";

const CONTACT_EMAIL = "phil.samaraev@gmail.com";

export default function MarketingFooter() {
  const { t } = useI18n();

  return (
    <footer className="border-t border-white/10 bg-background text-foreground">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-5 py-7 sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <Link to="/" className="flex w-fit items-baseline gap-2" aria-label="Samara Studio">
          <span className="text-[14px] font-semibold tracking-[0.22em]">SAMARA</span>
          <span className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">Studio</span>
        </Link>

        <nav aria-label={t("mk.footer.legal")} className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px]">
          <Link to="/privacy" className="text-foreground/75 transition-colors hover:text-primary">
            {t("mk.footer.privacy")}
          </Link>
          <Link to="/terms" className="text-foreground/75 transition-colors hover:text-primary">
            {t("mk.footer.terms")}
          </Link>
          <Link to="/login" className="text-foreground/75 transition-colors hover:text-primary">
            {t("mk.nav.login")}
          </Link>
          <a href={`mailto:${CONTACT_EMAIL}`} className="text-foreground/75 transition-colors hover:text-primary">
            {t("mk.footer.contact")}
          </a>
        </nav>

        <p className="text-[10.5px] text-muted-foreground">{t("mk.footer.rights")}</p>
      </div>
    </footer>
  );
}