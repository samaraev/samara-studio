import test from "node:test";
import assert from "node:assert/strict";
import { planState } from "../src/lib/commerce/pricing.js";

const NOW = new Date("2026-12-29T12:00:00Z").getTime();

function plan(overrides = {}) {
  return {
    code: "STARTER",
    tokens: 5,
    price_cents: 2000,
    active: true,
    visibility: "public",
    eligibility: "all",
    ...overrides,
  };
}

test("an ordinary package is purchasable at its list price", () => {
  const state = planState({ plan: plan(), now: NOW });
  assert.equal(state.purchasable, true);
  assert.equal(state.visible, true);
  assert.equal(state.priceCents, 2000);
  assert.equal(state.promoLive, false);
});

test("a live promotional price wins and the list price is kept", () => {
  const state = planState({
    plan: plan({ promo_price_cents: 1500, promo_ends_at: "2026-12-31T00:00:00Z" }),
    now: NOW,
  });
  assert.equal(state.priceCents, 1500);
  assert.equal(state.listPriceCents, 2000);
  assert.equal(state.promoLive, true);
});

test("an expired promotion falls back to the list price", () => {
  const state = planState({
    plan: plan({ promo_price_cents: 1500, promo_ends_at: "2026-12-01T00:00:00Z" }),
    now: NOW,
  });
  assert.equal(state.priceCents, 2000);
  assert.equal(state.promoLive, false);
});

test("an inactive package cannot be bought", () => {
  const state = planState({ plan: plan({ active: false }), now: NOW });
  assert.equal(state.purchasable, false);
  assert.equal(state.reason, "inactive");
});

test("a package before its start date is not open yet", () => {
  const state = planState({ plan: plan({ available_from: "2027-01-01T00:00:00Z" }), now: NOW });
  assert.equal(state.purchasable, false);
  assert.equal(state.reason, "not_started");
});

test("a package past its end date has ended", () => {
  const state = planState({ plan: plan({ available_until: "2026-12-01T00:00:00Z" }), now: NOW });
  assert.equal(state.purchasable, false);
  assert.equal(state.reason, "ended");
});

test("a hidden package is invisible to customers", () => {
  const state = planState({ plan: plan({ visibility: "hidden" }), now: NOW });
  assert.equal(state.visible, false);
  assert.equal(state.purchasable, false);
  assert.equal(state.reason, "hidden");
});

test("an operator still sees a hidden package", () => {
  const state = planState({ plan: plan({ visibility: "hidden" }), now: NOW, includeHidden: true });
  assert.equal(state.visible, true);
  assert.equal(state.purchasable, true);
});

test("a first purchase offer is closed to returning customers", () => {
  const state = planState({ plan: plan({ eligibility: "new_customers" }), now: NOW, hasPaidOrder: true });
  assert.equal(state.purchasable, false);
  assert.equal(state.reason, "new_customers_only");
});

test("a returning customer offer is closed to new customers", () => {
  const state = planState({
    plan: plan({ eligibility: "existing_customers" }),
    now: NOW,
    hasPaidOrder: false,
  });
  assert.equal(state.purchasable, false);
  assert.equal(state.reason, "existing_customers_only");
});

test("a missing package is reported, never priced", () => {
  const state = planState({ plan: null });
  assert.equal(state.purchasable, false);
  assert.equal(state.reason, "unknown_plan");
  assert.equal(state.priceCents, 0);
});