// Pricing and promotion rules. Pure: no database, no clock of its own, no formatting side effects
// beyond Intl. Everything the checkout does is decided here first, so the rules can be tested and
// the server never trusts a number that came from the browser.

export const PROMO_KINDS = ["percent", "fixed", "tokens"];

export function normalizeCode(code) {
  return String(code ?? "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "")
    .slice(0, 32);
}

export function formatMoney(cents, currency = "EUR", lang = "en") {
  const amount = Number(cents ?? 0) / 100;
  const locale = lang === "ru" ? "ru-RU" : "en-GB";
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency: currency || "EUR" }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency || "EUR"}`;
  }
}

// Why a code may not be used right now. The reason codes are stable so the UI can translate them.
export function promoState({ promo, now = Date.now(), uses, customerRedemptions = 0, hasPaidOrder = false } = {}) {
  if (!promo) return { ok: false, reason: "unknown_code" };
  if (promo.active === false) return { ok: false, reason: "inactive" };

  const expires = promo.expires_at ? new Date(promo.expires_at).getTime() : null;
  if (expires !== null && Number.isFinite(expires) && now >= expires) return { ok: false, reason: "expired" };

  const maxUses = Number(promo.max_uses ?? 0);
  const used = Number(uses ?? promo.uses ?? 0);
  if (maxUses > 0 && used >= maxUses) return { ok: false, reason: "used_up" };

  const limit = Number(promo.per_customer_limit ?? 1);
  if (limit > 0 && Number(customerRedemptions ?? 0) >= limit) return { ok: false, reason: "already_used" };

  if (promo.first_order_only === true && hasPaidOrder) return { ok: false, reason: "first_order_only" };

  return { ok: true, reason: "ok" };
}

export function applyPromo({ promo, subtotalCents = 0, now, uses, customerRedemptions, hasPaidOrder } = {}) {
  const state = promoState({ promo, now, uses, customerRedemptions, hasPaidOrder });
  if (!state.ok) return { ok: false, reason: state.reason, discountCents: 0, bonusTokens: 0 };

  const subtotal = Math.max(0, Math.round(Number(subtotalCents) || 0));
  const value = Number(promo.value ?? 0);

  if (promo.kind === "percent") {
    const percent = Math.max(0, Math.min(100, value));
    return { ok: true, reason: "ok", discountCents: Math.round((subtotal * percent) / 100), bonusTokens: 0 };
  }
  if (promo.kind === "fixed") {
    return { ok: true, reason: "ok", discountCents: Math.min(subtotal, Math.max(0, Math.round(value))), bonusTokens: 0 };
  }
  if (promo.kind === "tokens") {
    return { ok: true, reason: "ok", discountCents: 0, bonusTokens: Math.max(0, Math.round(value)) };
  }
  return { ok: false, reason: "unsupported_kind", discountCents: 0, bonusTokens: 0 };
}

export function orderTotals({ priceCents = 0, promo, now, uses, customerRedemptions, hasPaidOrder } = {}) {
  const subtotalCents = Math.max(0, Math.round(Number(priceCents) || 0));
  const applied = promo
    ? applyPromo({ promo, subtotalCents, now, uses, customerRedemptions, hasPaidOrder })
    : { ok: false, reason: "no_code", discountCents: 0, bonusTokens: 0 };

  return {
    subtotalCents,
    discountCents: applied.discountCents,
    totalCents: Math.max(0, subtotalCents - applied.discountCents),
    bonusTokens: applied.bonusTokens,
    promoOk: applied.ok,
    promoReason: applied.reason,
  };
}

export const PLAN_VISIBILITY = ["public", "hidden"];
export const PLAN_ELIGIBILITY = ["all", "new_customers", "existing_customers"];

// A package is only offered when it is active, inside its own availability window, eligible for this
// customer and not hidden. The effective price is the promotional price while that promotion runs.
export function planState({ plan, now = Date.now(), hasPaidOrder = false, includeHidden = false } = {}) {
  if (!plan) {
    return { visible: false, purchasable: false, reason: "unknown_plan", priceCents: 0, listPriceCents: 0 };
  }

  const listPriceCents = Math.max(0, Math.round(Number(plan.price_cents ?? 0)));
  const promoPrice = Math.round(Number(plan.promo_price_cents ?? 0));
  const promoEnds = plan.promo_ends_at ? new Date(plan.promo_ends_at).getTime() : null;
  const promoLive =
    promoPrice > 0 &&
    promoPrice < listPriceCents &&
    (promoEnds === null || !Number.isFinite(promoEnds) || now < promoEnds);

  const base = {
    visible: includeHidden || plan.visibility !== "hidden",
    priceCents: promoLive ? promoPrice : listPriceCents,
    listPriceCents,
    promoLive,
    promoPriceCents: promoLive ? promoPrice : null,
    promoEndsAt: promoLive ? plan.promo_ends_at ?? null : null,
  };

  if (plan.active === false) return { ...base, purchasable: false, reason: "inactive" };
  if (!base.visible) return { ...base, purchasable: false, reason: "hidden" };

  const from = plan.available_from ? new Date(plan.available_from).getTime() : null;
  if (from !== null && Number.isFinite(from) && now < from) {
    return { ...base, purchasable: false, reason: "not_started", startsAt: plan.available_from };
  }

  const until = plan.available_until ? new Date(plan.available_until).getTime() : null;
  if (until !== null && Number.isFinite(until) && now >= until) {
    return { ...base, purchasable: false, reason: "ended", endsAt: plan.available_until };
  }

  if (plan.eligibility === "new_customers" && hasPaidOrder) {
    return { ...base, purchasable: false, reason: "new_customers_only" };
  }
  if (plan.eligibility === "existing_customers" && !hasPaidOrder) {
    return { ...base, purchasable: false, reason: "existing_customers_only" };
  }

  return { ...base, purchasable: true, reason: "ok" };
}

// What one finished video costs inside a bundle. Used only as a hint next to a plan.
export function pricePerToken({ priceCents = 0, tokens = 0 } = {}) {
  const count = Number(tokens) || 0;
  if (!count) return null;
  return Math.round(Number(priceCents) / count);
}