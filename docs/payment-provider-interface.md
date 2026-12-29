# Payment provider interface

Nothing in this document has been activated. No provider is connected, no key is read, and the app
cannot take money. This is the contract a provider adapter must satisfy and the exact steps to turn
payments on later.

## What exists today

| Piece | State |
|---|---|
| Event normaliser (`normalizeEvent`) | Implemented and tested |
| Replay key (`eventKey`) | Implemented and tested |
| Amount and currency check (`validateAmount`) | Implemented and tested |
| Adapter contract, as data (`providerContract`) | Implemented and tested |
| Provider resolver (`resolveProvider`) | Implemented, always `configured: false`, every call throws |
| Credentials probe (presence only) | Implemented, reports booleans only |
| Adapter, checkout, webhook route | **Not implemented** |
| Ledger settlement on a provider event | Not implemented (test-mode settlement exists) |

`paymentsStatus()` is what the customer billing page and the operator console display: not
configured, test mode, with the contract attached.

## The adapter contract

An adapter is one module that implements exactly three calls:

```js
createCheckout({ orderId, amountCents, currency, description, successUrl, cancelUrl })
  -> { providerRef, redirectUrl }

verifyWebhook({ headers, rawBody, secret })
  -> boolean

parseEvent({ headers, rawBody })
  -> { id, type, orderId, amountCents, currency }
```

`type` must be one of `checkout.completed`, `payment.failed`, `payment.refunded`. Anything else is
refused by `normalizeEvent`.

## What the platform does with an event

1. Verify the signature with the adapter. A failed verification is a 401 and nothing else happens.
2. `normalizeEvent` the payload. Unsupported or malformed events are refused, not guessed at.
3. Load the order by `orderId` and refuse it if it is not `pending` or its total is wrong.
4. `validateAmount` against the stored `total_cents` and `currency`. A mismatch is refused.
5. Store the event id (replay protection) and settle with the idempotency key `event:<eventId>`.
6. Credit the ledger with `order:<orderId>`, mark the order paid, apply the promo within its limit,
   reward a qualifying referral.
7. On `payment.refunded`, post a reverse ledger entry (`kind: refund`), never a balance edit.

Settlement is never triggered by a success redirect or by a client-supplied status.

## Steps to enable payments

1. **Choose the provider.** Available in this region: Stripe, Base44 Payments (Wix Payments), PayPal.
2. **Connect it** in the app's Integrations and complete business verification in the provider
   dashboard. For PayPal, Base44 holds the only credentials: no client id or secret is written here.
3. **Add the secret** for the webhook signing key through the app's secrets, never in code or chat.
4. **Write one adapter** at `src/lib/payments/<provider>.server.js` implementing the three calls
   above, and return it from `resolveProvider()`.
5. **Add the webhook route** at `src/routes/api/public-routes/payments-<provider>.js`, with the
   adapter's `verifyWebhook` wired through `verifyCaller` from `@/lib/auth-middleware`, and the
   settlement steps above. Public routes are the only prefix a private app leaves reachable.
6. **Register the webhook URL** in the provider dashboard:
   `https://samara-edit-flow.base44.app/api/public-routes/payments-<provider>`.
7. **Confirm the currency and tax settings** and the payout account.
8. **Test in the provider's sandbox** with a real test card: one successful payment, one declined,
   one refund, one redelivered webhook (must not double credit).
9. **Flip the order flow** from `provider: manual` to the adapter and remove the operator-only test
   settlement path from the customer journey.
10. **Only then** switch `enforce_token_balance` on, after balances exist and the packages are
    published.

## Guardrails already in place

- `resolveProvider()` cannot report configured, so no code path can pretend to charge.
- Amounts and prices come from `PricingPlan` server-side, never from the browser.
- Order settlement is idempotent on the order id, and the provider event on the event id.
- Refunds are ledger rows, so a refund cannot silently change a balance.
- Every operator action around money is written to `AuditLog`.
