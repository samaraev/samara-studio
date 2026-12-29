import { createServerFn } from "@tanstack/react-start";

// The public price list. The PricingPlan entity is owner-only (it is an administrative table), so a
// visitor cannot read it directly; this function reads it with the service role and returns only the
// fields a marketing page may show. No input, no caller identity, nothing personal.
//
// Prices are never converted: RUB and USD are separate configured amounts on the record, exactly as
// the checkout reads them.
export const getPublicPlans = createServerFn({ method: "GET" }).handler(async ({ context }) => {
  const service = context.getBase44().asServiceRole;
  const [planPage, settingsPage] = await Promise.all([
    service.entities.PricingPlan.filter(
      { active: true, visibility: "public" },
      { sort: "sort", limit: 20 },
    ),
    service.entities.PlatformSettings.list({ limit: 1 }),
  ]);

  const items = Array.isArray(planPage) ? planPage : planPage?.items ?? [];
  const settings = (Array.isArray(settingsPage) ? settingsPage : settingsPage?.items ?? [])[0] ?? null;

  return {
    plans: items.map((plan) => ({
      code: plan.code,
      name_en: plan.name_en || plan.code,
      name_ru: plan.name_ru || plan.name_en || plan.code,
      description_en: plan.description_en || "",
      description_ru: plan.description_ru || plan.description_en || "",
      tokens: Number(plan.tokens ?? 0),
      price_usd_cents: Number(plan.price_cents_usd ?? plan.price_cents ?? 0),
      price_rub_cents: Number(plan.price_cents_rub ?? 0),
      trial: plan.trial === true,
      highlight: plan.highlight === true,
      badge_en: plan.badge_en || "",
      badge_ru: plan.badge_ru || "",
      valid_days: plan.credit_valid_days ?? null,
    })),
    creditsPerVideo: Number(settings?.tokens_per_video ?? 1) || 1,
    trialBonus: Number(settings?.new_customer_bonus_tokens ?? 0) || 0,
  };
});