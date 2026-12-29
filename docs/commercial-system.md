# Commercial system

Last updated: 29 December 2026, commercial configuration phase.

No payment provider is connected. Nothing in this system can take money. Every price is entered by
the owner; no price, cost or discount was invented in code.

Status labels used below: **implemented and tested** (pure logic with unit tests) · **implemented,
not exercised in a browser** · **simulated** · **pending**.

---

## 1. Credits

Customers buy and spend **credits**. AI token consumption, model names and GPU time are never shown
to them.

| Field | Meaning |
|---|---|
| `balance` | Credits the customer owns |
| `reserved` | Credits held against jobs that are still running |
| `available` | `balance - reserved` |
| `lifetime_purchased` | Credits bought or granted |
| `lifetime_spent` | Credits settled on completed videos |
| `lifetime_refunded` | Credits returned |

The customer sees Available first, then Reserved, then the lifetime line.

The entity fields keep their historical `tokens` names (`TokenAccount`, `TokenTransaction`,
`PlatformSettings.tokens_per_video`) so existing records stay valid. Only the wording the customer
sees says credits.

**Implemented and tested:** the arithmetic in `src/lib/commerce/credits.js`, 16 unit tests.

## 2. Billing classification

| Operation | Class | Credits |
|---|---|---|
| `ai_edit` | chargeable | yes, at completion |
| `final_render` | chargeable | yes, at completion |
| `rerender` | chargeable | yes, at completion |
| `project_create`, `project_update` | free | never |
| `upload`, `source_validation` | free | never |
| `timeline_edit`, `editor_save` | free | never |
| `version_restore` | free | never |
| `preview_review` | free | never |
| `download`, `delivery_retention` | free | never |
| `diagnostic` | free | never |
| `job_cancel` | free | never |

`src/lib/commerce/billing.js` owns this classification. There is no charge path anywhere in the
editor, the preview player or the download action: those server functions never touch the ledger.

**Implemented and tested:** classification and decision matrix, 18 unit tests.

## 3. The ledger

Every movement writes one `TokenTransaction` row carrying the resulting balance, reserved amount,
available amount and an idempotency key.

| Kind | Balance | Reserved | Meaning |
|---|---|---|---|
| `purchase` | +n | — | A bundle was paid or settled in test mode |
| `spend` | -n | -n | The billing event: a video finished processing |
| `reserve` | 0 | +n | A job started and its credits were held |
| `release` | 0 | -n | The job failed or was cancelled |
| `refund` | +n | — | Credits returned after a charge |
| `admin_credit` / `admin_debit` | ±n | — | Operator correction |
| `promo_bonus`, `referral_reward`, `signup_bonus` | +n | — | Grants |

Idempotency keys are derived from the job, so a retried request cannot move credits twice:

```
hold:job:<jobId>     settle:job:<jobId>     release:job:<jobId>     refund:job:<jobId>
order:<orderId>      referral:<referralId>  event:<providerEventId>
```

**Invariants:** the sign comes from the kind, never from the caller's number; a hold never touches
the balance; a settlement requires a matching hold; a debit cannot pass zero unless the policy flag
`allow_negative_balance` is on, which is off and documented as unsupported.

**Known limitation:** Base44 entities have no multi-row transaction, so a balance update and its
ledger row are two writes. Idempotency prevents a duplicate charge; it does not make the pair
atomic. The ledger row is the record to trust.

## 4. The billing event and the job lifecycle

One function decides everything (`billingDecision` in `billing.js`), and it is idempotent:

| Job state | Hold exists | Charge exists | Action |
|---|---|---|---|
| queued … cleaning | no | — | `hold` |
| queued … cleaning | yes | — | nothing |
| completed | yes | no | `settle` |
| completed | any | yes | nothing (already charged) |
| failed | yes | no | `release` |
| failed | no | yes, not refunded | `refund` |
| failed | no | yes, refunded | nothing |
| cancelled | yes | no | `release` |
| cancelled | no | yes, not refunded | `refund` |
| any, free kind | — | — | nothing |
| any, charging switched off | — | — | nothing, except release and refund |

- **No deduction before the billing event.** Credits are held when the job starts and leave the
  balance only when the job reports completed processing.
- **No duplicate deduction.** Each action writes one row with a key derived from the job id.
- **No double settlement.** A second settle finds no hold and is refused.
- **No negative balance** unless the documented policy flag is on, which it is not.
- **Correct refunds after failure.** A failure before completion releases the hold; a failure after a
  charge posts one refund.
- **Cancelled jobs** release their hold immediately in `cancelRenderJob`.
- **Partially completed jobs** are never charged as if they finished. They end failed, the hold is
  released, and an operator may post an explicit adjustment once the engine reports partial usage.
- **Reconciliation** runs when a project, the billing page or the commerce console loads, and on the
  operator's "Reconcile jobs" button. Only terminal jobs are examined, so a poll never writes while
  a job is running.

**Implemented and tested:** the decision matrix and a simulated end-to-end lifecycle, 18 tests.
**Implemented, not exercised in a browser:** the reconciliation calls in `getProjectWorkspace`,
`getBillingOverview`, `getAdminCommerce`, `cancelRenderJob` and `reconcileCredits`.

## 5. Packages

`PricingPlan` fields: code, English and Russian name and description, credit allowance, price,
currency, promotional price, promotional end date, available-from, available-until, visibility
(`public` / `hidden`), eligibility (`all` / `new_customers` / `existing_customers`), credit validity
in days, active flag, sort order, badge, highlight.

`planState` decides what a customer may buy and at what price:

| Situation | Result |
|---|---|
| active, in window, eligible, public | purchasable at the effective price |
| promotional price inside its window | effective price is the promotional one, list price kept for display |
| promotion expired | list price |
| before `available_from` | `not_started` |
| after `available_until` | `ended` |
| `active: false` | `inactive` |
| `visibility: hidden` | invisible to customers, visible to the operator |
| first-purchase offer, customer already paid | `new_customers_only` |
| returning-customer offer, customer never paid | `existing_customers_only` |

`credit_valid_days` is stored and shown but **not enforced**: credit expiry needs a ledger ageing
rule, which is listed as pending rather than faked.

**Implemented and tested:** availability and promotional pricing, 12 tests.
**Implemented, not exercised in a browser:** the package editor and the customer package grid.

## 6. Processing cost model

`PlatformSettings.cost_model`:

```json
{
  "mode": "flat",
  "flat_credits": 1,
  "per_source_minute": 0,
  "per_analysis_minute": 0,
  "per_gpu_minute": 0,
  "per_render_minute": 0,
  "per_output_minute": 0,
  "per_model_call": 0,
  "minimum_credits": 1,
  "rounding": "ceil"
}
```

- **flat** (default): one chargeable operation costs `flat_credits`. This is a price, not a
  measurement, and the code says so.
- **usage**: credits are derived from what the engine reports: source duration, analysis seconds,
  model calls, GPU seconds, render seconds, output duration and completion status.
- A result is labelled **measured** only when every required field is present *and* the job
  completed. Anything less is labelled **estimated**, with the missing fields listed.
- The hold is deterministic (`flat_credits`, or `minimum_credits` in usage mode), so a customer is
  never asked to cover an estimate that could grow.
- At settlement a measured cost is used; otherwise the hold stands. The charge is capped at what was
  held, and any surplus hold is released.

No processing cost is invented: every rate defaults to zero except the flat price, and the rates are
entered by the owner.

**Implemented and tested:** 11 unit tests.
**Pending:** the engine does not yet report usage, so no measured cost exists in production. Nothing
reads `provenance.usage` today except the cost model, which returns `estimated`.

## 7. Promotions and referrals

Promo codes: percentage, fixed amount or bonus credits, with total uses, per-customer limit,
first-order-only flag and expiry. A code is validated when the order is created **and again when the
order settles**, so a code exhausted in between is refused rather than exceeded. A refused
redemption is stored as `rejected` with the reason.

Referrals: a customer's code exists before the first invite; self-referral and a second referral are
refused; a referral stays `pending` until a qualifying paid order, then rewards the referrer once,
keyed `referral:<id>`.

Reporting (operator console): per code — uses, remaining, applied, used, rejected, discount total;
referrals — invites, pending, qualified, rewarded, credits paid, and the last 25 rows.

**Implemented and tested:** promo rules and limits, referral reward idempotency key.
**Implemented, not exercised in a browser:** the reporting panels and the settlement guard.

## 8. Orders and settlement

`createTokenOrder` reads the package and the code server-side, applies `planState`, computes totals
with `orderTotals` and stores a `pending` order with `provider: manual`, `test_mode: true`. No card
is touched. The customer may cancel a pending order, which also rejects its redemption.

`settleTestOrder` (operator only, test mode) credits the purchase through the ledger with key
`order:<id>`, marks the order paid, increments promo usage within its limit and rewards a qualifying
referral. Pressing it twice returns the first result.

**Simulated only.** Real settlement requires a provider webhook (section 9).

## 9. Payment provider readiness

The interface, the normaliser, the replay key and the amount check are implemented and tested
(`src/lib/payments/provider.js`, `provider.server.js`). No adapter exists, no key is read, and
`resolveProvider()` reports `configured: false`, so any attempt to create a checkout throws.

Exact enablement steps are in `docs/payment-provider-interface.md`.

## 10. What is not implemented

- Live payments, checkout, webhooks and refunds through a provider.
- Credit expiry enforcement.
- Subscriptions.
- Automatic scheduled reconciliation (it is event-driven and manual today).
- Atomic multi-row posting (platform limitation, documented).

## 11. Engine telemetry and future usage pricing

A processing attempt can now be priced from what the engine measured, not only from a flat price:

- `src/lib/engine/telemetry-contract.js` defines contract version 1 and the four value kinds
  (`measured`, `estimated`, `unavailable`, `not_applicable`). A value the engine did not send is never
  turned into a number.
- `src/lib/engine/cost-breakdown.js` turns a report into a figure with the breakdown, the rules that
  fired and the missing fields, so an operator can explain it.
- `src/lib/engine/attempts.js` decides which report wins when one is replayed, late or contradictory.
- Attempts are stored in `ProcessingAttempt` (admin-only) and shown at `/engine`.

Behaviour is unchanged for customers: `mode: "flat"` is still the default, no rates were entered, no
prices were seeded and `enforce_token_balance` is off. A usage figure can never exceed the hold, and
incomplete telemetry is labelled `estimated` or `reserved`, never `measured`.

Documents: `docs/engine-telemetry-contract.md`, `docs/engine-integration.md`,
`docs/processing-cost-model.md`, `docs/billing-lifecycle.md`.
