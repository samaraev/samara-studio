# Pricing and currency

The official launch prices, how the currency is chosen, and what a package record may contain.

Implementation: `src/lib/commerce/pricing.js` (rules), `src/lib/commerce/catalog.js` (the official
figures), `base44/entities/PricingPlan.jsonc` (the records), `src/lib/commerce-fns.js` (checkout).
Status: **implemented, seeded and tested**. Payments are still not connected: an order is created
`pending` and nothing charges a card.

## 1. The official prices

Stored as integer minor units (kopecks and cents). Both currencies are configured independently; no
exchange rate exists anywhere in the app.

| Package | Videos | RUB | per video | USD | per video |
|---|---|---|---|---|---|
| Free trial (`TRIAL`) | 1 | 0 ₽ | — | $0.00 | — |
| Starter (`STARTER`) | 10 | 969 ₽ | 96.90 ₽ | $13.00 | $1.30 |
| Creator (`CREATOR`) | 25 | 2 269 ₽ | 90.76 ₽ | $27.95 | $1.118 |
| Studio (`STUDIO`) | 50 | 4 219 ₽ | 84.38 ₽ | $51.35 | $1.027 |

In the database: 96900 / 226900 / 421900 minor units for roubles, 1300 / 2795 / 5135 for dollars.
`price_version` on each record is `2026-12-launch`.

The free trial is a package like the others, with `trial: true`, price 0 in both currencies,
eligibility `new_customers` and **one video**. It is not an unlimited plan: `trialEligibility()` refuses
a second trial order for the same customer, and a pending or paid trial order consumes it (a cancelled
one does not).

## 2. Currency selection

Deterministic, with no conversion step:

- English interface → **USD**
- Russian interface → **RUB**
- anything else → USD

`currencyForLang(lang)` is the only mapping. The browser sends a language, never an amount and never a
currency. The server turns that language into a currency, then reads the price from the package record
in that currency. A package with no price in the requested currency is not offered there at all
(`currency_unavailable`) rather than being shown at a converted or zero amount.

Formatting follows the currency, not just the interface language: `$13.00` and `2 269 ₽`, with the
per-video hint keeping three decimals (`$1.118`) so the published comparison is not rounded away.

## 3. Package configuration

Each `PricingPlan` record carries: `code`, `name_en`, `name_ru`, `description_en`, `description_ru`,
`tokens` (finished videos), `price_cents_rub`, `price_cents_usd`, `promo_price_cents_rub`,
`promo_price_cents_usd`, `promo_ends_at`, `available_from`, `available_until`, `visibility`,
`eligibility`, `trial`, `price_version`, `active`, `sort`, `badge_en`, `badge_ru`, `highlight`.

`planPrice(plan, currency)` resolves the amount in this order:

1. the explicit field for that currency (`price_cents_rub` / `price_cents_usd`), including a
   deliberate 0;
2. otherwise, for an older record, `price_cents` when `currency` matches the requested one;
3. otherwise unconfigured → the package is not sold in that currency.

Editing is done in the admin console (**Commerce → Credit packages**), which now has a RUB field and a
USD field per package, plus a free-trial switch. There is no second billing system: the same
`PricingPlan` entity, the same `planState()` gate, the same ledger.

Customers buy **finished-video credits**, and the package card says "10 finished videos" rather than
talking about tokens.

## 4. Checkout

`createTokenOrder({ planCode, promoCode?, lang })`:

- currency = `currencyForLang(lang)`; the amount = `planState({ plan, currency }).priceCents`;
- the order stores that currency, that subtotal, the discount and the total, plus the package name in
  the language used;
- a promo code is re-validated against the subtotal in that currency;
- the free trial is checked for a previous order;
- the audit entry records the amount and the currency.

The order keeps the currency it was created in forever. Nothing converts an existing order, a balance
or a ledger entry: `OrderList` and `OrderTable` format each order with its own stored currency.

There is no multi-step checkout yet, so a currency cannot change mid-flow. If one is added later, the
rule is: the currency is fixed when the order is created, and the order is the source of truth
afterwards.

## 5. Migration and existing data

Nothing was migrated or recalculated. The three new packages were inserted with both currencies; no
existing order, balance, transaction, promo redemption or referral was touched, and no customer was
charged. Before this change the package table was empty, so there was nothing to convert.

The single-currency path is still supported: a record with only `price_cents` and `currency` keeps
selling exactly as before, which is what the older tests exercise.

## 6. What is not implemented

- No payment provider. Orders stay `pending`; settling one is an operator test action that grants
  credits without money.
- No automatic currency conversion, by design.
- No per-customer currency preference beyond the interface language: the language is persisted on the
  account (`language`) and decides the currency of the next order.
- The wallet balance itself is in credits, not money, so it has no currency to display.

## 7. Manual steps

1. Prices are already seeded; adjust them in **Commerce → Credit packages** if the launch figures
   change. Each currency has its own field.
2. `PlatformSettings.currency` (Commerce → Settings) still labels the wallet record and admin reports.
   It does **not** price a package. Leave it unless you want the account label changed.
3. A promotion needs both a RUB and a USD promo price, otherwise the discounted amount only applies in
   the currency that has one.
