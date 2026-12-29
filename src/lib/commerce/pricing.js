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

// The two currencies Samara Studio sells in. They are separate configured prices on the package, not
// a conversion of one into the other: no exchange rate exists anywhere in this code.
export const SUPPORTED_CURRENCIES = ["RUB", "USD"];
export const CURRENCY_BY_LANG = { en: "USD", ru: "RUB" };
export const DEFAULT_CURRENCY = "USD";

// The site language decides the currency, deterministically: English -> USD, Russian -> RUB.
export function currencyForLang(lang) {
  return CURRENCY_BY_LANG[String(lang ?? "").trim().toLowerCase()] ?? DEFAULT_CURRENCY;
}

export function normalizeCurrency(value, fallback = DEFAULT_CURRENCY) {
  const code = String(value ?? "").trim().toUpperCase();
  return SUPPORTED_CURRENCIES.includes(code) ? code : fallback;
}

// The symbol and the number formatting follow the currency, not only the interface language:
// a dollar amount is always written "$13.00" and a rouble amount "2 269 ₽".
function localeFor(currency, lang) {
  if (currency === "RUB") return "ru-RU";
  if (currency === "USD") return "en-US";
  return lang === "ru" ? "ru-RU" : "en-GB";
}

export function formatMoney(cents, currency = DEFAULT_CURRENCY, lang = "en") {
  const amount = Number(cents ?? 0) / 100;
  const code = String(currency || DEFAULT_CURRENCY).toUpperCase();
  try {
    return new Intl.NumberFormat(localeFor(code, lang), { style: "currency", currency: code }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${code}`;
  }
}

// A per-video hint is not always a whole number of minor units (27.95 / 25 = 1.118 USD), so it keeps
// up to three decimals instead of rounding the customer's comparison out of existence.
export function formatUnitPrice(minorAmount, currency = DEFAULT_CURRENCY, lang = "en") {
  const amount = Number(minorAmount ?? 0) / 100;
  const code = String(currency || DEFAULT_CURRENCY).toUpperCase();
  try {
    return new Intl.NumberFormat(localeFor(code, lang), {
      style: "currency",
      currency: code,
      minimumFractionDigits: 2,
      maximumFractionDigits: 3,
    }).format(amount);
  } catch {
    return `${amount.toFixed(3)} ${code}`;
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

// The configured price of one package in one currency.
//
// An explicit field (`price_cents_rub`, `price_cents_usd`) wins whenever it exists, including a
// deliberate 0 for the free trial. Older packages that only carry the single `price_cents` and their
// own `currency` keep working untouched. A package with no price in the requested currency is not
// sold in that currency at all, so a customer is never quoted an invented amount.
export function planPrice(plan, currency) {
  const requested = String(currency ?? "").trim().toUpperCase();
  const legacyCurrency = String(plan?.currency ?? "").trim().toUpperCase() || "EUR";
  const code = SUPPORTED_CURRENCIES.includes(requested) ? requested : legacyCurrency;
  const suffix = code === "RUB" ? "rub" : code === "USD" ? "usd" : null;

  const explicit = suffix ? plan?.[`price_cents_${suffix}`] : undefined;
  const configured = explicit !== null && explicit !== undefined && Number.isFinite(Number(explicit));
  if (configured) {
    const promo = plan?.[`promo_price_cents_${suffix}`];
    return {
      currency: code,
      listPriceCents: Math.max(0, Math.round(Number(explicit))),
      promoPriceCents: Number.isFinite(Number(promo)) ? Math.max(0, Math.round(Number(promo))) : 0,
      source: "explicit",
    };
  }

  const legacyPrice = plan?.price_cents;
  const legacyConfigured =
    legacyCurrency === code &&
    legacyPrice !== null &&
    legacyPrice !== undefined &&
    Number.isFinite(Number(legacyPrice));
  if (legacyConfigured) {
    return {
      currency: code,
      listPriceCents: Math.max(0, Math.round(Number(legacyPrice))),
      promoPriceCents: Number.isFinite(Number(plan?.promo_price_cents))
        ? Math.max(0, Math.round(Number(plan.promo_price_cents)))
        : 0,
      source: "legacy",
    };
  }

  return { currency: code, listPriceCents: 0, promoPriceCents: 0, source: "unconfigured" };
}

// The free trial is a package like any other, but it may be taken once. A cancelled order does not
// consume it; a pending or paid one does, so it cannot be farmed for unlimited free videos.
export function trialEligibility({ plan, orders = [] } = {}) {
  if (plan?.trial !== true) return { trial: false, ok: true, reason: "ok" };
  const used = orders.some(
    (order) => order?.plan_code === plan.code && order?.status !== "cancelled",
  );
  return { trial: true, ok: !used, reason: used ? "trial_used" : "ok" };
}

// A package is only offered when it is active, inside its own availability window, eligible for this
// customer and not hidden. The effective price is the promotional price while that promotion runs.
export function planState({
  plan,
  currency,
  now = Date.now(),
  hasPaidOrder = false,
  includeHidden = false,
} = {}) {
  if (!plan) {
    return {
      visible: false,
      purchasable: false,
      reason: "unknown_plan",
      priceCents: 0,
      listPriceCents: 0,
      currency: normalizeCurrency(currency, DEFAULT_CURRENCY),
    };
  }

  const priced = planPrice(plan, currency);
  const listPriceCents = priced.listPriceCents;
  const promoPrice = priced.promoPriceCents;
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
    currency: priced.currency,
    priceSource: priced.source,
    trial: plan.trial === true,
  };

  if (plan.active === false) return { ...base, purchasable: false, reason: "inactive" };
  if (!base.visible) return { ...base, purchasable: false, reason: "hidden" };
  // No configured price in this currency: the package simply is not offered here, rather than being
  // shown at a converted or zero amount.
  if (priced.source === "unconfigured") {
    return { ...base, purchasable: false, reason: "currency_unavailable" };
  }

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

// The same hint without rounding to whole minor units, so 27.95 / 25 stays 1.118 rather than 1.12.
export function pricePerUnit({ priceCents = 0, tokens = 0 } = {}) {
  const count = Number(tokens) || 0;
  if (!count) return null;
  return Number(priceCents) / count;
}