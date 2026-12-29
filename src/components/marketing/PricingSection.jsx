import { Link } from "@tanstack/react-router";
import { ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/AuthContext";
import { useI18n } from "@/lib/i18n";
import { returnToSearch } from "@/lib/authReturnTo";
import { track } from "@/lib/marketing/analytics";
import { currencyForLang, formatMoney, formatUnitPrice } from "@/lib/commerce/pricing";
import { cn } from "@/lib/utils";
import Section from "./Section";

// Prices come from the PricingPlan records through getPublicPlans: nothing is hardcoded here and the
// two currencies are never derived from one another.
export default function PricingSection({ plans = [], creditsPerVideo = 1 }) {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const currency = currencyForLang(lang);
  const russian = lang === "ru";

  return (
    <Section id="pricing" eyebrow={t("mk.pricing.eyebrow")} title={t("mk.pricing.title")} lead={t("mk.pricing.lead")}>
      {plans.length ? (
        <div className="mt-10 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {plans.map((plan) => {
            const name = russian ? plan.name_ru : plan.name_en;
            const description = russian ? plan.description_ru : plan.description_en;
            const cents = russian ? plan.price_rub_cents : plan.price_usd_cents;
            const badge = russian ? plan.badge_ru : plan.badge_en;
            const perVideo = plan.tokens > 0 && cents > 0 ? Math.round(cents / plan.tokens) : null;
            const dark = plan.highlight === true;
            const target = user ? (plan.trial ? "/create" : "/billing") : "/register";
            const search = user ? undefined : returnToSearch(plan.trial ? "/create" : "/billing");

            return (
              <div
                key={plan.code}
                className={cn(
                  "flex flex-col rounded-xl border p-5",
                  dark ? "border-ink bg-ink text-paper" : "border-ink-line bg-paper-card text-ink",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[14px] font-medium">{name}</h3>
                  {plan.highlight ? (
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.5 text-[9px] uppercase tracking-[0.14em]",
                        dark ? "bg-paper/15 text-paper" : "bg-ink text-paper",
                      )}
                    >
                      {t("mk.pricing.popular")}
                    </span>
                  ) : badge ? (
                    <span className="rounded border border-ink-line px-1.5 py-0.5 text-[9px] uppercase tracking-[0.14em] text-ink-muted">
                      {badge}
                    </span>
                  ) : null}
                </div>

                <div className="mt-4">
                  <span className="font-editorial text-[34px] leading-none tracking-[-0.02em]">
                    {plan.trial ? t("mk.pricing.trial") : formatMoney(cents, currency, lang)}
                  </span>
                  {!plan.trial && perVideo ? (
                    <p className={cn("mt-1.5 text-[11px]", dark ? "text-paper/60" : "text-ink-muted")}>
                      {formatUnitPrice(perVideo, currency, lang)} {t("mk.pricing.perVideo")}
                    </p>
                  ) : (
                    <p className={cn("mt-1.5 text-[11px]", dark ? "text-paper/60" : "text-ink-muted")}>
                      {t("mk.pricing.trialNote")}
                    </p>
                  )}
                </div>

                <p className={cn("mt-4 flex items-center gap-1.5 text-[12px]", dark ? "text-paper/85" : "text-ink")}>
                  <Check className="h-3.5 w-3.5 shrink-0 text-primary" strokeWidth={2.5} />
                  {t("mk.pricing.videos", { n: plan.tokens })}
                </p>
                {description ? (
                  <p className={cn("mt-2 text-[11.5px] leading-relaxed", dark ? "text-paper/60" : "text-ink-muted")}>
                    {description}
                  </p>
                ) : null}

                <div className="mt-auto pt-5">
                  <Button
                    asChild
                    size="sm"
                    className={cn(
                      "h-9 w-full gap-1.5",
                      dark
                        ? "bg-paper text-ink hover:bg-paper/90"
                        : "bg-ink text-paper hover:bg-ink/90",
                    )}
                  >
                    <Link
                      to={target}
                      search={search}
                      onClick={() =>
                        track("marketing_plan_click", { plan: plan.code, currency, location: "pricing" })
                      }
                    >
                      {plan.trial ? t("mk.pricing.startFree") : t("mk.pricing.choose", { plan: name })}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="mt-8 text-[13px] text-ink-muted">{t("common.loading")}</p>
      )}

      <div className="mt-6 grid gap-2 border-t border-ink-line pt-4 text-[11.5px] leading-relaxed text-ink-muted">
        <p>
          {t("mk.pricing.currencyNote")}{" "}
          <span className="text-ink">
            {creditsPerVideo === 1 ? "1 video = 1 credit" : `1 video = ${creditsPerVideo} credits`}
          </span>
        </p>
        <p>{t("mk.pricing.paymentNote")}</p>
      </div>
    </Section>
  );
}