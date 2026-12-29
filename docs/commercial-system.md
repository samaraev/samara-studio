# Commercial system

No payment provider is connected, so nothing in this system can take money. The architecture,
ledger, pricing, promotions, referrals and operator tooling are built and testable in test mode.

## Tokens

- One finished video costs `PlatformSettings.tokens_per_video` tokens (default 1). The owner sets it;
  no price is invented anywhere in the code.
- `PlatformSettings.enforce_token_balance` defaults to **false**. While it is false, an AI edit runs
  exactly as before and nothing is charged. When the owner switches it on, `queueRenderJob` checks
  the balance before creating the job and posts the spend after it, with the idempotency key
  `spend:job:<jobId>`.
- A customer who cannot afford a video is told the cost and their balance, and no job is created.

## The ledger is authoritative

`TokenAccount.balance` is a convenience mirror. The truth is `TokenTransaction`: every movement
writes one row with the signed token count, the resulting balance, a kind, a reference and, where a
retry is possible, an idempotency key. The rules live in `src/lib/commerce/ledger.js`:

- The sign comes from the kind (`purchase`, `refund`, `admin_credit`, `promo_bonus`,
  `referral_reward`, `signup_bonus` credit; `spend`, `admin_debit` debit), never from the number the
  caller sent.
- A debit can never take a balance below zero.
- A zero amount or an unknown kind is refused.
- A repeated idempotency key returns the original transaction instead of posting a second one.

Known limitation: Base44 entities have no multi-row transaction, so a balance update and its ledger
row are two writes. The idempotency key prevents duplicate charges; it does not make the pair
atomic. If the second write fails, the ledger is the record to trust.

## Pricing plans

`PricingPlan`: code, English and Russian name and description, token count, price in cents, currency,
active flag, sort order, badge and highlight. The owner creates them in `/commerce`; the customer
sees active plans on `/billing`. **No bundles are seeded**, because inventing prices would be
inventing the product's commercial terms.

## Orders

`createTokenOrder` validates the plan, applies any promo code, computes the totals server-side with
`src/lib/commerce/pricing.js`, and stores an `Order` with `status: pending`, `provider: manual`,
`test_mode: true`. No card is touched. The customer can cancel a pending order; cancelling also
rejects its promo redemption.

`settleTestOrder` (operator only) is the test-mode settlement path: it credits the tokens through the
ledger, marks the order paid, increments promo usage, and rewards a qualifying referral. It is
idempotent on `order:<id>`, so pressing it twice cannot double-credit.

## Promotions

`PromoCode` supports percentage, fixed-amount and bonus-token codes, with total uses, per-customer
limits, a first-order-only flag and an expiry date. `PromoRedemption` records who used what on which
order. Validation is pure and unit-tested: expired, used up, already used, inactive, first-order-only
and unknown codes each return a distinct reason the UI translates.

## Referrals

Every token account carries a referral code derived from the customer id. `applyReferralCode`
refuses self-referral, refuses a second referral on the same account, and refuses an unknown code.
A referral stays `pending` until an order settles; only then, and only if the purchased token count
meets `referral_qualifying_tokens`, is the referrer credited with `referral_reward_tokens`, once,
with the idempotency key `referral:<id>`.

## Operator console (`/commerce`)

- Commercial settings: tokens per video, enforcement switch, referral reward and qualifying amount,
  retention windows, currency.
- Token bundles: create and edit, prices entered in currency units and stored as cents.
- Promo codes: create and edit.
- Orders with test settlement.
- Token accounts with a one-click "credit this customer" path.
- Audit trail of every operator action.

## What a payment provider still needs

To take real money, one provider must be connected (Stripe, Wix Payments/Base44 Payments, or PayPal
through Base44's built-in payments). That requires:

1. **Provider connection** in the app's Integrations, with the business verified in the provider's
   dashboard.
2. **Server-side checkout creation** — the price and token count must come from `PricingPlan`, never
   from the browser.
3. **A signed webhook** at a public route, verifying the provider signature and the event id, with
   replay protection (store the event id and refuse duplicates).
4. **Settlement on the webhook only**, never on a success redirect: credit tokens with
   `order:<orderId>` as the idempotency key, mark the order paid, apply the promo, qualify the
   referral.
5. **Refunds and disputes** as reverse transactions (`kind: refund`), which the ledger already
   supports.
6. **Currency and tax settings** confirmed by the owner.

Subscriptions are not implemented. The plan model is a one-off bundle, which is what the ledger and
orders support today.
