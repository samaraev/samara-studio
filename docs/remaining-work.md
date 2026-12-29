# Remaining work

Last updated: 29 December 2026, after the commercial configuration phase.

Status labels: **done and tested** · **built, not exercised in a browser** · **simulated** ·
**pending** · **needs an owner decision**.

## Done and tested

- Credit arithmetic: balance, reserved, available, settlement, release, refund, adjustment
  (16 tests).
- Billing classification and the job lifecycle decision matrix, including free operations, failure,
  cancellation, partial completion and charging switched off (18 tests).
- The processing cost model: flat and usage modes, measured versus estimated, minimum, rounding,
  settlement cap (11 tests).
- Package availability: windows, promotional price, visibility, eligibility (12 tests).
- Payment provider contract: event normalisation, replay key, amount and currency validation
  (11 tests).
- A simulated commercial lifecycle from purchase through hold, settlement, failure, cancellation and
  refund, with the safety properties asserted (18 tests).
- All ten commercial entity schemas, including the new credit and package fields, round-tripped
  through create and delete.
- Production build clean. Full suite: 160 tests, 160 passing.

## Built, not exercised in a browser

- The customer credit page: available, reserved and spent, package grid with promotional prices and
  unavailability reasons, promo entry, orders, credit activity including holds, referral code.
- The operator commerce console: settings with the cost model and refund policy, credit ledger
  totals with a reconcile button, package editor with promotional price and availability windows,
  promo code editor, orders, promo and referral reporting, audit trail.
- Reconciliation on project load, billing load, commerce load and cancellation.
- The dashboard credit card showing available and reserved.

## Simulated

- Order settlement (`settleTestOrder`). No money moves, no card exists, no provider is involved. The
  ledger, promo usage and referral reward follow the real path so they can be tested.
- Reconciliation against real jobs. The logic is tested, but no production job has ever carried a
  hold, because the worker is paused and charging is off.

## Pending

1. **A payment provider adapter, webhook and checkout.** See `docs/payment-provider-interface.md`.
2. **Usage reporting from the engine.** The cost model reads `provenance.usage`; until the engine
   reports durations and GPU time, every usage-priced figure is an estimate.
3. **Credit expiry enforcement.** `credit_valid_days` is stored and shown, not enforced.
4. **Atomic multi-row posting.** A balance update and its ledger row are two writes. Idempotency
   covers duplicates; a transaction would cover interruption.
5. **Per-customer rate limits** on order creation, promo validation and referral application.
6. **A uniqueness constraint** on promo usage and on one referral per invited customer.
7. **Scheduled reconciliation** so a hold is settled even if nobody opens the page.
8. **Email notifications**: delivery ready, delivery expiring, payment settled.
9. **The finished-clip editor** and the approval flow, which need the engine's incremental re-render
   contract.
10. **Removal of the legacy 90 MB Base44 upload fallback.**

## Needs an owner decision

- **Package prices, credit allowances and promotional prices.** None were invented; the packages
  table is empty until you enter them.
- **Credits per video** and whether the cost model stays flat or moves to usage pricing.
- **Switching credit charging on** (`enforce_token_balance`), only after balances and packages exist.
- **Refund policy** for failed and cancelled jobs (both on by default).
- **Whether credit expiry should exist at all**, and over what period.
- **The payment provider** and the currency and tax settings.
- **Retention windows and live deletion**, which remain off.

## Engine telemetry (phase 3)

Implemented in Base44: contract v1, normalisation and kinds, attempt storage, replay and ordering
rules, telemetry-driven cost breakdown, the authenticated engine endpoint, the operator diagnostics
screen, customer phases, and 49 contract tests.

Still needed, in order:

1. **`ENGINE_TOKEN` (and optionally `ENGINE_ID`) must be set** in app secrets and in the engine
   config. Until then the endpoint answers `503 engine_token_not_configured`.
2. **The Rust client must send `attempt` reports.** The field names are fixed by
   `docs/engine-telemetry-contract.md`; the endpoint is live and validated.
3. **One real job end to end**, with telemetry, then a second customer to prove isolation. The
   production worker remains paused for this phase.
4. **Agree the engine's stage vocabulary** so customer phases map cleanly.
5. **Then, and only then, consider usage pricing**: compare measured figures against the flat price on
   collected history before changing `cost_model.mode`.
6. **Scheduled reconciliation**, still absent: settlement happens on job creation, cancellation, view
   load and the operator action.
