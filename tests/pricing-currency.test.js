// Pricing and currency rules: the official launch catalogue, deterministic currency selection, and
// the guarantee that a package is only sold at a price that was configured for that currency.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CURRENCY_BY_LANG,
  currencyForLang,
  formatMoney,
  formatUnitPrice,
  normalizeCurrency,
  orderTotals,
  planPrice,
  planState,
  pricePerToken,
  pricePerUnit,
  trialEligibility,
} from "../src/lib/commerce/pricing.js";
import { OFFICIAL_CATALOG_VERSION, OFFICIAL_PACKAGES, officialPlanRecord } from "../src/lib/commerce/catalog.js";

const NOW = Date.parse("2026-12-29T12:00:00Z");
const byCode = (code) => OFFICIAL_PACKAGES.find((entry) => entry.code === code);

test("language selects the currency deterministically", () => {
  assert.equal(currencyForLang("en"), "USD");
  assert.equal(currencyForLang("ru"), "RUB");
  assert.equal(currencyForLang("EN"), "USD");
  assert.equal(currencyForLang("de"), "USD", "an unknown language falls back to USD, never to a converted amount");
  assert.equal(currencyForLang(undefined), "USD");
  assert.deepEqual(CURRENCY_BY_LANG, { en: "USD", ru: "RUB" });
  assert.equal(normalizeCurrency("rub"), "RUB");
  assert.equal(normalizeCurrency("eur"), "USD");
});

test("the official catalogue carries the agreed RUB and USD prices", () => {
  assert.equal(OFFICIAL_CATALOG_VERSION, "2026-12-launch");
  assert.equal(byCode("STARTER").price_cents_rub, 96900);
  assert.equal(byCode("STARTER").price_cents_usd, 1300);
  assert.equal(byCode("STARTER").tokens, 10);

  assert.equal(byCode("CREATOR").price_cents_rub, 226900);
  assert.equal(byCode("CREATOR").price_cents_usd, 2795);
  assert.equal(byCode("CREATOR").tokens, 25);

  assert.equal(byCode("STUDIO").price_cents_rub, 421900);
  assert.equal(byCode("STUDIO").price_cents_usd, 5135);
  assert.equal(byCode("STUDIO").tokens, 50);
});

test("the effective price per video matches the published figures", () => {
  assert.equal(pricePerUnit({ priceCents: byCode("STARTER").price_cents_rub, tokens: 10 }), 9690);
  assert.equal(pricePerUnit({ priceCents: byCode("CREATOR").price_cents_rub, tokens: 25 }), 9076);
  assert.equal(pricePerUnit({ priceCents: byCode("STUDIO").price_cents_rub, tokens: 50 }), 8438);

  assert.equal(pricePerUnit({ priceCents: byCode("STARTER").price_cents_usd, tokens: 10 }), 130);
  assert.equal(pricePerUnit({ priceCents: byCode("CREATOR").price_cents_usd, tokens: 25 }), 111.8);
  assert.equal(pricePerUnit({ priceCents: byCode("STUDIO").price_cents_usd, tokens: 50 }), 102.7);
});

test("money is written in the currency's own format", () => {
  assert.equal(formatMoney(96900, "RUB", "ru"), formatMoney(96900, "RUB", "en"), "the rouble format does not depend on the UI language");
  assert.match(formatMoney(96900, "RUB"), /969/);
  assert.match(formatMoney(96900, "RUB"), /₽/);
  assert.match(formatMoney(1300, "USD"), /\$13\.00/);
  assert.match(formatMoney(2795, "USD"), /\$27\.95/);
  assert.match(formatMoney(5135, "USD"), /\$51\.35/);
  assert.doesNotMatch(formatMoney(1300, "USD"), /₽/);
  assert.doesNotMatch(formatMoney(96900, "RUB"), /\$/);
});

test("the per-video hint keeps three decimals instead of rounding 1.118 away", () => {
  assert.equal(formatUnitPrice(111.8, "USD"), "$1.118");
  assert.equal(formatUnitPrice(130, "USD"), "$1.30");
  assert.equal(formatUnitPrice(102.7, "USD"), "$1.027");
  assert.match(formatUnitPrice(9690, "RUB"), /96,90/);
  assert.match(formatUnitPrice(8438, "RUB"), /84,38/);
  // The integer-cent helper stays available for callers that only need a whole number.
  assert.equal(pricePerToken({ priceCents: 1300, tokens: 10 }), 130);
});

test("a package is priced from its own currency field, never by conversion", () => {
  const plan = { ...officialPlanRecord(byCode("CREATOR")) };
  const usd = planPrice(plan, "USD");
  const rub = planPrice(plan, "RUB");
  assert.equal(usd.listPriceCents, 2795);
  assert.equal(usd.currency, "USD");
  assert.equal(rub.listPriceCents, 226900);
  assert.equal(rub.currency, "RUB");
  assert.equal(usd.source, "explicit");
  assert.equal(rub.source, "explicit");
});

test("a legacy single-currency package still works", () => {
  const legacy = { code: "OLD", tokens: 5, price_cents: 2000, currency: "EUR", active: true, visibility: "public" };
  const state = planState({ plan: legacy, now: NOW });
  assert.equal(state.purchasable, true);
  assert.equal(state.priceCents, 2000);
  assert.equal(state.priceSource, "legacy");
});

test("a package with no price in the requested currency is not sold there", () => {
  const rubOnly = {
    code: "RUBONLY",
    tokens: 10,
    price_cents_rub: 96900,
    currency: "USD",
    active: true,
    visibility: "public",
  };
  const inRub = planState({ plan: rubOnly, currency: "RUB", now: NOW });
  const inUsd = planState({ plan: rubOnly, currency: "USD", now: NOW });
  assert.equal(inRub.purchasable, true);
  assert.equal(inRub.priceCents, 96900);
  assert.equal(inUsd.purchasable, false);
  assert.equal(inUsd.reason, "currency_unavailable");
  assert.equal(inUsd.priceCents, 0, "no invented amount is ever shown");
});

test("the free trial is free, limited to new customers and stays a real package", () => {
  const trial = officialPlanRecord(byCode("TRIAL"));
  const state = planState({ plan: trial, currency: "RUB", now: NOW });
  assert.equal(state.purchasable, true);
  assert.equal(state.priceCents, 0);
  assert.equal(state.trial, true);
  assert.equal(state.currency, "RUB");
  assert.equal(trial.tokens, 1, "a trial is one video, never an unlimited plan");

  const returning = planState({ plan: trial, currency: "USD", now: NOW, hasPaidOrder: true });
  assert.equal(returning.purchasable, false);
  assert.equal(returning.reason, "new_customers_only");

  // A zero order is still an order: the total cannot go below zero.
  const totals = orderTotals({ priceCents: 0 });
  assert.equal(totals.totalCents, 0);
});

test("the trial may be taken once and only once", () => {
  const trial = byCode("TRIAL");
  assert.deepEqual(trialEligibility({ plan: trial, orders: [] }), { trial: true, ok: true, reason: "ok" });
  assert.equal(trialEligibility({ plan: trial, orders: [{ plan_code: "TRIAL", status: "pending" }] }).reason, "trial_used");
  assert.equal(trialEligibility({ plan: trial, orders: [{ plan_code: "TRIAL", status: "paid" }] }).reason, "trial_used");
  assert.equal(
    trialEligibility({ plan: trial, orders: [{ plan_code: "TRIAL", status: "cancelled" }] }).ok,
    true,
    "a cancelled trial order did not consume it",
  );
  assert.equal(trialEligibility({ plan: byCode("STARTER"), orders: [] }).trial, false);
});

test("checkout takes the currency and the amount from the server, not the caller", () => {
  const source = readFileSync(new URL("../src/lib/commerce-fns.js", import.meta.url), "utf8");
  const create = source.slice(source.indexOf("export const createTokenOrder"));
  const body = create.slice(0, create.indexOf("export const cancelOwnOrder"));

  assert.match(body, /const currency = currencyForLang\(data\.lang\)/, "currency is derived from the language enum");
  assert.match(body, /planState\(\{ plan, currency, hasPaidOrder \}\)/, "the price comes from the stored package");
  assert.match(body, /currency: priced\.currency/, "the order stores the currency it was priced in");
  assert.doesNotMatch(body, /totalCents: Number\(data\./, "no amount is accepted from the request");
  assert.doesNotMatch(body, /currency: data\.currency/, "no currency is accepted from the request");

  const overview = source.slice(source.indexOf("export const getBillingOverview"));
  assert.match(overview.slice(0, 4000), /currencyForLang\(data\?\.lang\)/);
});

test("the plan schema keeps both currencies and stays admin-only", () => {
  const schema = readFileSync(new URL("../base44/entities/PricingPlan.jsonc", import.meta.url), "utf8");
  for (const field of ["price_cents_rub", "price_cents_usd", "promo_price_cents_rub", "promo_price_cents_usd", "trial"]) {
    assert.match(schema, new RegExp(`"${field}"`), `${field} exists on the package`);
  }
  assert.match(
    schema,
    /"read":\s*\{\s*"user_condition":\s*\{\s*"email":\s*"phil\.samaraev@gmail\.com"/,
    "customers cannot read packages directly",
  );
  assert.match(
    schema,
    /"update":\s*\{\s*"user_condition":\s*\{\s*"email":\s*"phil\.samaraev@gmail\.com"/,
    "customers cannot change a price",
  );
});