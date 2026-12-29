import test from "node:test";
import assert from "node:assert/strict";
import {
  checkoutKey,
  eventKey,
  normalizeEvent,
  providerContract,
  validateAmount,
} from "../src/lib/payments/provider.js";

const EVENT = {
  id: "evt_123",
  type: "checkout.completed",
  orderId: "order_1",
  amountCents: 2000,
  currency: "eur",
};

test("a well formed event is accepted and normalised", () => {
  const result = normalizeEvent(EVENT);
  assert.equal(result.ok, true);
  assert.equal(result.event.currency, "EUR");
  assert.equal(result.event.paid, true);
  assert.equal(result.event.refunded, false);
});

test("an event without an id is refused, because it could not be deduplicated", () => {
  assert.equal(normalizeEvent({ ...EVENT, id: "" }).reason, "missing_event_id");
});

test("an unsupported event type is refused", () => {
  assert.equal(normalizeEvent({ ...EVENT, type: "charge.succeeded" }).reason, "unsupported_event");
});

test("an event without an order is refused", () => {
  assert.equal(normalizeEvent({ ...EVENT, orderId: "" }).reason, "missing_order");
});

test("a fractional or negative amount is refused", () => {
  assert.equal(normalizeEvent({ ...EVENT, amountCents: 19.99 }).reason, "invalid_amount");
  assert.equal(normalizeEvent({ ...EVENT, amountCents: -1 }).reason, "invalid_amount");
});

test("a malformed currency is refused", () => {
  assert.equal(normalizeEvent({ ...EVENT, currency: "euro" }).reason, "invalid_currency");
});

test("the event id is the replay protection key", () => {
  assert.equal(eventKey({ id: "evt_123" }), "event:evt_123");
  assert.equal(eventKey({}), "");
  assert.equal(checkoutKey("order_1"), "checkout:order_1");
});

test("an amount that does not match the stored order is refused", () => {
  const result = validateAmount({
    expectedCents: 2000,
    actualCents: 1000,
    expectedCurrency: "EUR",
    actualCurrency: "EUR",
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "amount_mismatch");
});

test("a currency that does not match the stored order is refused", () => {
  const result = validateAmount({
    expectedCents: 2000,
    actualCents: 2000,
    expectedCurrency: "EUR",
    actualCurrency: "USD",
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, "currency_mismatch");
});

test("a matching payment passes the check", () => {
  assert.deepEqual(
    validateAmount({
      expectedCents: 2000,
      actualCents: 2000,
      expectedCurrency: "EUR",
      actualCurrency: "eur",
    }),
    { ok: true, reason: "ok" },
  );
});

test("the adapter contract is documented as data", () => {
  const contract = providerContract();
  assert.equal(contract.adapter.length, 3);
  assert.ok(contract.platform.length >= 4);
  assert.ok(contract.pending.length >= 3);
});