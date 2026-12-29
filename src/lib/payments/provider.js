// The payment provider contract, in its pure half.
//
// No provider is connected and no live payment is possible. This module defines the exact shape an
// adapter must produce and the checks the platform runs on it, so connecting a provider later is an
// adapter plus a webhook, not a redesign of the ledger.

export const PROVIDER_IDS = ["stripe", "wix", "paypal"];

export const EVENT_TYPES = ["checkout.completed", "payment.failed", "payment.refunded"];

export const CURRENCY_PATTERN = /^[A-Z]{3}$/;

export function normalizeEvent(raw = {}) {
  const source = raw && typeof raw === "object" ? raw : {};
  const id = String(source.id ?? "").trim();
  const type = String(source.type ?? "").trim();
  const orderId = String(source.orderId ?? "").trim();
  const currency = String(source.currency ?? "").trim().toUpperCase();
  const amountCents = Number(source.amountCents);

  if (!id) return { ok: false, reason: "missing_event_id" };
  if (!EVENT_TYPES.includes(type)) return { ok: false, reason: "unsupported_event" };
  if (!orderId) return { ok: false, reason: "missing_order" };
  if (!Number.isInteger(amountCents) || amountCents < 0) return { ok: false, reason: "invalid_amount" };
  if (!CURRENCY_PATTERN.test(currency)) return { ok: false, reason: "invalid_currency" };

  return {
    ok: true,
    event: {
      id,
      type,
      orderId,
      amountCents,
      currency,
      paid: type === "checkout.completed",
      refunded: type === "payment.refunded",
      receivedAt: source.receivedAt ?? null,
    },
  };
}

// Replay protection: the provider's own event id is the key, so a redelivered webhook cannot settle
// an order twice.
export function eventKey(event = {}) {
  const id = String(event.id ?? "").trim();
  return id ? `event:${id}` : "";
}

export function checkoutKey(orderId) {
  const id = String(orderId ?? "").trim();
  return id ? `checkout:${id}` : "";
}

// The amount a provider reports must equal the amount the platform stored. Anything else is refused
// rather than reconciled by guessing.
export function validateAmount({ expectedCents, actualCents, expectedCurrency, actualCurrency } = {}) {
  const expected = Number(expectedCents);
  const actual = Number(actualCents);
  if (!Number.isInteger(expected) || !Number.isInteger(actual)) return { ok: false, reason: "invalid_amount" };
  if (expected !== actual) return { ok: false, reason: "amount_mismatch" };
  const want = String(expectedCurrency ?? "").toUpperCase();
  const got = String(actualCurrency ?? "").toUpperCase();
  if (!want || !got || want !== got) return { ok: false, reason: "currency_mismatch" };
  return { ok: true, reason: "ok" };
}

// What an adapter must implement. Kept as data so the readiness report can be generated instead of
// written by hand.
export function providerContract() {
  return {
    adapter: [
      "createCheckout({ orderId, amountCents, currency, description, successUrl, cancelUrl }) -> { providerRef, redirectUrl }",
      "verifyWebhook({ headers, rawBody, secret }) -> boolean",
      "parseEvent({ headers, rawBody }) -> { id, type, orderId, amountCents, currency }",
    ],
    platform: [
      "Normalise the adapter event with normalizeEvent and refuse anything unsupported.",
      "Check the amount and currency with validateAmount against the stored order.",
      "Settle the order with the idempotency key eventKey(event), never on a success redirect.",
      "Credit the ledger with order:<orderId>, then mark the order paid and apply the promo.",
      "Post refunds as reverse ledger entries with the same idempotency discipline.",
    ],
    pending: [
      "Choose the provider and connect it in the app's integrations.",
      "Implement one adapter file that satisfies the three calls above.",
      "Register the signed webhook at a public route and store the event id before settling.",
      "Verify the business, currency and tax settings in the provider dashboard.",
    ],
  };
}