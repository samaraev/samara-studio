// The official Samara Studio launch catalogue, in one place.
//
// This is the source of the seeded packages and the reference the tests check. At runtime the
// PricingPlan records are authoritative, so the owner can run a promotion from the admin console
// without a deploy; this module never prices an order itself.
//
// Prices are integer minor units of each currency, configured separately. USD is not derived from
// RUB: there is no exchange rate in this file, and none anywhere else in the app.

export const OFFICIAL_CATALOG_VERSION = "2026-12-launch";

export const OFFICIAL_PACKAGES = [
  {
    code: "TRIAL",
    tokens: 1,
    price_cents_rub: 0,
    price_cents_usd: 0,
    trial: true,
    eligibility: "new_customers",
    visibility: "public",
    active: true,
    sort: 0,
    highlight: false,
    name_en: "Free trial",
    name_ru: "Пробное видео",
    badge_en: "Free",
    badge_ru: "Бесплатно",
    description_en: "One finished video to try the studio. New customers only, one per account.",
    description_ru: "Одно готовое видео для знакомства со студией. Только для новых клиентов, одно на аккаунт.",
  },
  {
    code: "STARTER",
    tokens: 10,
    price_cents_rub: 96900,
    price_cents_usd: 1300,
    trial: false,
    eligibility: "all",
    visibility: "public",
    active: true,
    sort: 10,
    highlight: false,
    name_en: "Starter",
    name_ru: "Старт",
    badge_en: "",
    badge_ru: "",
    description_en: "10 finished videos for a first month of short-form posts.",
    description_ru: "10 готовых видео для первого месяца коротких публикаций.",
  },
  {
    code: "CREATOR",
    tokens: 25,
    price_cents_rub: 226900,
    price_cents_usd: 2795,
    trial: false,
    eligibility: "all",
    visibility: "public",
    active: true,
    sort: 20,
    highlight: true,
    name_en: "Creator",
    name_ru: "Креатор",
    badge_en: "Popular",
    badge_ru: "Выбирают чаще",
    description_en: "25 finished videos: the best balance for a weekly posting rhythm.",
    description_ru: "25 готовых видео: лучший баланс для еженедельных публикаций.",
  },
  {
    code: "STUDIO",
    tokens: 50,
    price_cents_rub: 421900,
    price_cents_usd: 5135,
    trial: false,
    eligibility: "all",
    visibility: "public",
    active: true,
    sort: 30,
    highlight: false,
    name_en: "Studio",
    name_ru: "Студия",
    badge_en: "",
    badge_ru: "",
    description_en: "50 finished videos at the lowest price per video.",
    description_ru: "50 готовых видео по самой низкой цене за видео.",
  },
];

// The payload written to PricingPlan when the catalogue is seeded. `price_cents`/`currency` are kept
// in step with USD so any older reader still shows a sane amount.
export function officialPlanRecord(entry) {
  return {
    ...entry,
    currency: "USD",
    price_cents: entry.price_cents_usd,
    price_version: OFFICIAL_CATALOG_VERSION,
  };
}