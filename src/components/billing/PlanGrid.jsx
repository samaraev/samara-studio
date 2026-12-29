import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMoney, formatUnitPrice, pricePerUnit } from "@/lib/commerce/pricing";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const COPY = {
  en: {
    buy: "Buy",
    empty: "No packages published yet.",
    perVideo: "about {price} per video",
    credits: "{count} finished videos",
    trialNote: "One free trial per account.",
    promo: "Offer ends {date}",
    reasons: {
      inactive: "Not on sale",
      not_started: "Not open yet",
      ended: "Offer ended",
      hidden: "Not available",
      new_customers_only: "First purchase only",
      existing_customers_only: "Returning customers",
    },
  },
  ru: {
    buy: "Купить",
    empty: "Пакеты пока не опубликованы.",
    perVideo: "около {price} за видео",
    credits: "{count} готовых видео",
    trialNote: "Одно пробное видео на аккаунт.",
    promo: "Предложение до {date}",
    reasons: {
      inactive: "Не продаётся",
      not_started: "Ещё не открыт",
      ended: "Предложение завершено",
      hidden: "Недоступен",
      new_customers_only: "Только для первой покупки",
      existing_customers_only: "Для постоянных клиентов",
    },
  },
};

export default function PlanGrid({ plans = [], busy = "", onBuy }) {
  const { lang } = useI18n();
  const copy = COPY[lang] ?? COPY.en;

  if (!plans.length) {
    return (
      <p className="rounded-lg border border-dashed hairline px-3 py-6 text-center text-[12px] text-muted-foreground">
        {copy.empty}
      </p>
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {plans.map((plan) => {
        const name = (lang === "ru" ? plan.name_ru : plan.name_en) || plan.name_en || plan.code;
        const description = (lang === "ru" ? plan.description_ru : plan.description_en) || "";
        const badge = (lang === "ru" ? plan.badge_ru : plan.badge_en) || "";
        const currency = plan.currency || "USD";
        const price = plan.price_effective_cents ?? plan.price_cents;
        const listPrice = plan.price_cents;
        const perVideo = pricePerUnit({ priceCents: price, tokens: plan.tokens });
        const purchasable = plan.purchasable !== false;
        const reason = plan.unavailable_reason && plan.unavailable_reason !== "ok"
          ? copy.reasons[plan.unavailable_reason] ?? plan.unavailable_reason
          : "";

        return (
          <div
            key={plan.id}
            className={cn(
              "flex flex-col rounded-lg border p-4",
              plan.highlight ? "border-primary/45 bg-primary/[0.07]" : "hairline bg-[hsl(var(--surface-1))]",
              !purchasable && "opacity-70",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-[13px] font-medium">{name}</p>
              {badge ? (
                <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[9.5px] uppercase tracking-wider text-primary">
                  {badge}
                </span>
              ) : null}
            </div>

            <div className="mt-2 flex items-baseline gap-2">
              <p className="text-[24px] font-semibold leading-none mono-num">
                {formatMoney(price, currency, lang)}
              </p>
              {plan.promo_live && Number(listPrice) > Number(price) ? (
                <p className="text-[12px] text-muted-foreground line-through mono-num">
                  {formatMoney(listPrice, currency, lang)}
                </p>
              ) : null}
            </div>

            <p className="mt-1 text-[11.5px] text-muted-foreground mono-num">
              {copy.credits.replace("{count}", plan.tokens)}
            </p>

            {plan.promo_live && plan.promo_ends_at ? (
              <p className="mt-0.5 text-[10.5px] text-primary/80">
                {copy.promo.replace(
                  "{date}",
                  new Date(plan.promo_ends_at).toLocaleDateString(lang === "ru" ? "ru-RU" : "en-GB", {
                    day: "2-digit",
                    month: "short",
                  }),
                )}
              </p>
            ) : null}

            {perVideo !== null && perVideo > 0 ? (
              <p className="mt-0.5 text-[10.5px] text-muted-foreground/80">
                {copy.perVideo.replace("{price}", formatUnitPrice(perVideo, currency, lang))}
              </p>
            ) : null}

            {plan.trial ? (
              <p className="mt-0.5 text-[10.5px] text-primary/80">{copy.trialNote}</p>
            ) : null}

            {description ? (
              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{description}</p>
            ) : null}

            {reason ? <p className="mt-2 text-[10.5px] text-muted-foreground/80">{reason}</p> : null}

            <Button
              size="sm"
              variant={plan.highlight ? "default" : "outline"}
              className="mt-3 w-full"
              disabled={Boolean(busy) || !purchasable}
              onClick={() => onBuy(plan.code)}
            >
              {busy === plan.code ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : copy.buy}
            </Button>
          </div>
        );
      })}
    </div>
  );
}