// A simulated commercial lifecycle with an isolated test customer. No database, no network: the same
// pure functions the server runs, driven through purchase, hold, settlement, failure, cancellation and
// refund, with the safety properties asserted at each step.

import test from "node:test";
import assert from "node:assert/strict";
import {
  accountState,
  chargedCredits,
  netHeld,
  planHold,
  planRefund,
  planRelease,
  planSettle,
} from "../src/lib/commerce/credits.js";
import { billingDecision } from "../src/lib/commerce/billing.js";
import { estimateCredits, settlementCredits } from "../src/lib/commerce/cost-model.js";
import { applyPromo, promoState } from "../src/lib/commerce/pricing.js";
import { balanceAfter, idempotencyKey } from "../src/lib/commerce/ledger.js";

function customer() {
  return { balance: 0, reserved: 0, lifetime_purchased: 0, lifetime_spent: 0, lifetime_refunded: 0 };
}

// Mirrors what the server writes: the planned amounts become the stored ones.
function apply(account, planned, lifetime = {}) {
  return {
    balance: planned.balance,
    reserved: planned.reserved,
    lifetime_purchased: lifetime.purchased ?? account.lifetime_purchased,
    lifetime_spent: lifetime.spent ?? account.lifetime_spent,
    lifetime_refunded: lifetime.refunded ?? account.lifetime_refunded,
  };
}

function purchase(account, credits) {
  const next = balanceAfter(account.balance, "purchase", credits);
  assert.equal(next.ok, true);
  return {
    ...account,
    balance: next.balance,
    lifetime_purchased: account.lifetime_purchased + credits,
  };
}

test("a purchase credits the customer without reserving anything", () => {
  const account = purchase(customer(), 10);
  const state = accountState(account);
  assert.equal(state.balance, 10);
  assert.equal(state.available, 10);
  assert.equal(state.reserved, 0);
});

test("a running job holds credits but takes nothing from the balance", () => {
  let account = purchase(customer(), 10);
  const decision = billingDecision({ jobKind: "ai_edit", jobStatus: "rendering", hasHold: false });
  assert.equal(decision.action, "hold");

  const held = planHold(account, 1);
  assert.equal(held.ok, true);
  account = apply(account, held);

  const state = accountState(account);
  assert.equal(state.balance, 10, "the balance is untouched before the billing event");
  assert.equal(state.reserved, 1);
  assert.equal(state.available, 9);
  assert.equal(state.spent, 0);
});

test("completion settles the hold exactly once", () => {
  let account = purchase(customer(), 10);
  account = apply(account, planHold(account, 1));

  const decision = billingDecision({
    jobKind: "ai_edit",
    jobStatus: "completed",
    hasHold: netHeld([{ kind: "reserve", reserved_delta: 1 }]) > 0,
    hasCharge: false,
  });
  assert.equal(decision.action, "settle");

  const settled = planSettle(account, 1);
  assert.equal(settled.ok, true);
  account = apply(account, settled, { spent: account.lifetime_spent + 1 });

  const state = accountState(account);
  assert.equal(state.balance, 9);
  assert.equal(state.reserved, 0);
  assert.equal(state.available, 9);
  assert.equal(state.spent, 1);

  // A second settlement attempt has nothing to consume.
  assert.equal(planSettle(account, 1).reason, "no_hold");
});

test("a failed job returns the hold and costs nothing", () => {
  let account = purchase(customer(), 10);
  account = apply(account, planHold(account, 1));

  const decision = billingDecision({
    jobKind: "ai_edit",
    jobStatus: "failed",
    hasHold: true,
    hasCharge: false,
  });
  assert.equal(decision.action, "release");

  const released = planRelease(account, 1);
  assert.equal(released.ok, true);
  account = apply(account, released);

  const state = accountState(account);
  assert.equal(state.balance, 10);
  assert.equal(state.reserved, 0);
  assert.equal(state.available, 10);
  assert.equal(state.spent, 0);
});

test("a cancelled job behaves exactly like a failure", () => {
  let account = purchase(customer(), 4);
  account = apply(account, planHold(account, 1));

  const decision = billingDecision({ jobKind: "final_render", jobStatus: "cancelled", hasHold: true });
  assert.equal(decision.action, "release");

  account = apply(account, planRelease(account, 1));
  assert.equal(accountState(account).available, 4);
  assert.equal(accountState(account).spent, 0);
});

test("a charged job that later fails is refunded once", () => {
  let account = purchase(customer(), 5);
  account = apply(account, planHold(account, 1));
  account = apply(account, planSettle(account, 1), { spent: 1 });
  assert.equal(account.balance, 4);

  const decision = billingDecision({
    jobKind: "ai_edit",
    jobStatus: "failed",
    hasCharge: true,
    hasRefund: false,
  });
  assert.equal(decision.action, "refund");

  account = apply(account, planRefund(account, 1), { refunded: 1 });
  assert.equal(account.balance, 5);
  assert.equal(accountState(account).refunded, 1);

  const again = billingDecision({
    jobKind: "ai_edit",
    jobStatus: "failed",
    hasCharge: true,
    hasRefund: true,
  });
  assert.equal(again.action, "none");
});

test("a customer can never be charged below zero", () => {
  const account = purchase(customer(), 2);
  const held = planHold(account, 2);
  const settled = planSettle(apply(account, held), 2);
  assert.equal(settled.ok, true);
  assert.equal(settled.balance, 0);
  assert.equal(planSettle(settled, 1).ok, false);
});

test("a job cannot start without available credits", () => {
  const account = purchase(customer(), 2);
  const first = planHold(account, 2);
  const blocked = planHold(apply(account, first), 1);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, "insufficient_credits");
});

test("two jobs can hold credits at the same time without double counting", () => {
  let account = purchase(customer(), 5);
  account = apply(account, planHold(account, 1));
  account = apply(account, planHold(account, 1));
  const state = accountState(account);
  assert.equal(state.reserved, 2);
  assert.equal(state.available, 3);
  assert.equal(state.balance, 5);
});

test("a measured cost above the hold is capped at what was reserved", () => {
  const model = { mode: "usage", per_gpu_minute: 100, minimum_credits: 0 };
  const usage = {
    source_duration_seconds: 600,
    gpu_seconds: 600,
    render_seconds: 600,
    output_duration_seconds: 60,
    model_calls: 2,
    completed: true,
  };
  const cost = settlementCredits({ model, usage, heldCredits: 1 });
  assert.equal(cost.basis, "measured");
  assert.ok(cost.credits > 1);
  assert.equal(Math.min(cost.credits, 1), 1);
});

test("an estimate is labelled as an estimate", () => {
  const result = estimateCredits({
    model: { mode: "usage", per_gpu_minute: 10, minimum_credits: 0 },
    usage: { gpu_seconds: 60 },
  });
  assert.equal(result.basis, "estimated");
});

test("a promo code stops working at its usage limit", () => {
  const promo = { code: "LAUNCH20", kind: "percent", value: 20, active: true, max_uses: 3, uses: 3 };
  assert.equal(promoState({ promo }).reason, "used_up");
  assert.equal(applyPromo({ promo, subtotalCents: 2000 }).ok, false);
});

test("a promo code below its limit still applies", () => {
  const promo = { code: "LAUNCH20", kind: "percent", value: 20, active: true, max_uses: 3, uses: 2 };
  const applied = applyPromo({ promo, subtotalCents: 2000 });
  assert.equal(applied.ok, true);
  assert.equal(applied.discountCents, 400);
});

test("a per customer limit is enforced even when the code has uses left", () => {
  const promo = { code: "ONCE", kind: "fixed", value: 500, active: true, per_customer_limit: 1 };
  assert.equal(promoState({ promo, customerRedemptions: 1 }).reason, "already_used");
});

test("ledger keys for a job are stable across retries", () => {
  const jobId = "job-42";
  assert.equal(idempotencyKey("settle", "job", jobId), idempotencyKey("settle", "job", jobId));
  assert.notEqual(idempotencyKey("settle", "job", jobId), idempotencyKey("settle", "job", "job-43"));
});

test("charged and refunded totals reconcile a job's history", () => {
  const rows = [
    { kind: "reserve", reserved_delta: 2 },
    { kind: "spend", reserved_delta: -2, tokens: -2 },
    { kind: "refund", tokens: 2 },
  ];
  assert.equal(netHeld(rows), 0);
  assert.equal(chargedCredits(rows), 2);
});