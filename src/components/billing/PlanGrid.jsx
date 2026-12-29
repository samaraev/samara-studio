import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMoney, pricePerToken } from "@/lib/commerce/pricing";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const COPY = {
  en: { buy: "Buy", empty: "No bundles published yet.", perVideo: "about {price} per video", badge: "Bundles" },
  ru: { buy: "Купить", empty: "Наборы пока не опубликованы.", perVideo: "около {price} за видео", badge: "Наборы" },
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
        const perVideo = pricePerToken({ priceCents: plan.price_cents, tokens: plan.tokens });
        return (
          <div
            key={plan.id}
            className={cn(
              "flex flex-col rounded-lg border p-4",
              plan.highlight ? "border-primary/45 bg-primary/[0.07]" : "hairline bg-[hsl(var(--surface-1))]",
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
            <p className="mt-2 text-[24px] font-semibold leading-none mono-num">
              {formatMoney(plan.price_cents, plan.currency || "EUR", lang)}
            </p>
            <p className="mt-1 text-[11.5px] text-muted-foreground mono-num">
              {plan.tokens} {lang === "ru" ? "токенов" : "tokens"}
            </p>
            {perVideo ? (
              <p className="mt-0.5 text-[10.5px] text-muted-foreground/80">
                {copy.perVideo.replace("{price}", formatMoney(perVideo, plan.currency || "EUR", lang))}
              </p>
            ) : null}
            {description ? (
              <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{description}</p>
            ) : null}
            <Button
              size="sm"
              variant={plan.highlight ? "default" : "outline"}
              className="mt-3 w-full"
              disabled={Boolean(busy)}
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