import test from "node:test";
import assert from "node:assert/strict";
import {
  applyPromo,
  formatMoney,
  normalizeCode,
  orderTotals,
  pricePerToken,
  promoState,
} from "../src/lib/commerce/pricing.js";

const NOW = Date.parse("2026-12-29T12:00:00Z");

test("a code is normalised before it is compared", () => {
  assert.equal(normalizeCode("  launch-20 "), "LAUNCH-20");
  assert.equal(normalizeCode("bad code!!"), "BADCODE");
  assert.equal(normalizeCode(null), "");
});

test("a percentage code discounts the subtotal", () => {
  const totals = orderTotals({
    priceCents: 5000,
    promo: { kind: "percent", value: 20, active: true, per_customer_limit: 1 },
    now: NOW,
  });
  assert.equal(totals.discountCents, 1000);
  assert.equal(totals.totalCents, 4000);
  assert.equal(totals.promoOk, true);
});

test("a percentage above 100 cannot make the order negative", () => {
  const totals = orderTotals({
    priceCents: 5000,
    promo: { kind: "percent", value: 150, active: true, per_customer_limit: 0 },
    now: NOW,
  });
  assert.equal(totals.discountCents, 5000);
  assert.equal(totals.totalCents, 0);
});

test("a fixed discount is capped at the subtotal", () => {
  const totals = orderTotals({
    priceCents: 1200,
    promo: { kind: "fixed", value: 5000, active: true, per_customer_limit: 0 },
    now: NOW,
  });
  assert.equal(totals.discountCents, 1200);
  assert.equal(totals.totalCents, 0);
});

test("a token code grants bonus tokens and discounts nothing", () => {
  const applied = applyPromo({
    promo: { kind: "tokens", value: 3, active: true, per_customer_limit: 0 },
    subtotalCents: 5000,
    now: NOW,
  });
  assert.equal(applied.bonusTokens, 3);
  assert.equal(applied.discountCents, 0);
});

test("an expired code is refused", () => {
  const state = promoState({
    promo: { kind: "percent", value: 10, active: true, expires_at: "2026-12-01T00:00:00Z" },
    now: NOW,
  });
  assert.deepEqual(state, { ok: false, reason: "expired" });
});

test("a code that ran out of uses is refused", () => {
  const state = promoState({ promo: { kind: "percent", value: 10, max_uses: 5, uses: 5 }, now: NOW });
  assert.deepEqual(state, { ok: false, reason: "used_up" });
});

test("a customer who already used the code is refused", () => {
  const state = promoState({
    promo: { kind: "percent", value: 10, per_customer_limit: 1 },
    customerRedemptions: 1,
    now: NOW,
  });
  assert.deepEqual(state, { ok: false, reason: "already_used" });
});

test("a first-order-only code is refused for a returning customer", () => {
  const state = promoState({
    promo: { kind: "percent", value: 10, per_customer_limit: 5, first_order_only: true },
    hasPaidOrder: true,
    now: NOW,
  });
  assert.deepEqual(state, { ok: false, reason: "first_order_only" });
});

test("an inactive code is refused and an unknown one is not an error", () => {
  assert.equal(promoState({ promo: { kind: "percent", value: 10, active: false }, now: NOW }).reason, "inactive");
  assert.equal(promoState({ promo: null, now: NOW }).reason, "unknown_code");
});

test("no code means the subtotal is the total", () => {
  const totals = orderTotals({ priceCents: 2500, now: NOW });
  assert.equal(totals.totalCents, 2500);
  assert.equal(totals.promoOk, false);
  assert.equal(totals.promoReason, "no_code");
});

test("money is formatted for both languages", () => {
  assert.match(formatMoney(5000, "EUR", "en"), /50/);
  assert.match(formatMoney(5000, "EUR", "ru"), /50/);
});

test("price per token is only a hint and never divides by zero", () => {
  assert.equal(pricePerToken({ priceCents: 9000, tokens: 10 }), 900);
  assert.equal(pricePerToken({ priceCents: 9000, tokens: 0 }), null);
});