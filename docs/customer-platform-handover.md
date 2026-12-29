# Customer platform handover

Last updated: 29 December 2026, commercial configuration phase.
Application: https://samara-edit-flow.base44.app

Production safety for this phase: worker `samara-win-01` stayed paused, job
`6b32cb36072ae96e4784e085` stayed queued at attempts 0, project `test 1` was not touched, no job was
created, claimed or processed, no customer media was uploaded or deleted, no payment provider was
connected and no live payment or deletion was activated.

Status labels: **implemented and tested** · **implemented, not exercised in a browser** ·
**simulated** · **pending**.

---

## 1. What was inspected

The commercial modules written in the previous phase (`pricing.js`, `ledger.js`, `ledger.server.js`,
`commerce-fns.js`, `admin-fns.js`), the four commercial entities, the customer billing page and its
four components, the operator commerce page and its five components, the dashboard wallet card, the
i18n dictionary, the job queue and cancellation server functions, and the worker API source
(read only, never modified).

## 2. What already worked before this phase

Authentication, projects, resumable multipart upload to Tigris with the source policy, job queueing
with duplicate protection, live status, preview, signed download, versions, the timeline editor,
storage and worker administration, retention dry runs, the audit page, and the first commercial
skeleton: wallet, packages, orders, promo codes, referrals, audit log.

## 3. What changed in this phase

- **Credits replace tokens for customers.** The unit, the wording, the navigation label, the
  dashboard card and the billing page all say credits. AI token consumption is never exposed.
- **Reserved credits.** A hold model: `balance`, `reserved`, `available`, `spent`, `refunded`.
- **One billing event.** Credits are held when a job starts and taken only when processing completes.
  Failure and cancellation release the hold; a charged job that fails is refunded once.
- **Billing classification.** Only `ai_edit`, `final_render` and `rerender` are chargeable. Editing,
  review, versions, uploads, downloads and diagnostics are free by construction.
- **Configurable cost model.** Flat or usage-based, with rates, minimum and rounding, and a strict
  measured-versus-estimated label.
- **Full package configuration.** Promotional price and end date, availability window, visibility,
  eligibility, credit validity, active flag.
- **Promo limits enforced at settlement**, not only at order creation.
- **Operator reporting** for promo redemptions and referral rewards, plus credit ledger totals and a
  reconcile action.
- **Payment provider interface** with a normaliser, replay key, amount check and documented
  enablement steps. Still impossible to charge anything.
- **Documentation**: `commercial-system.md` rewritten, `payment-provider-interface.md` added,
  `remaining-work.md` rewritten.

## 4. Files modified

Added: `src/lib/commerce/credits.js`, `billing.js`, `cost-model.js`, `reconcile.server.js`;
`src/lib/payments/provider.js`, `provider.server.js`; `src/components/admin/CreditsSummary.jsx`,
`ReportsPanel.jsx`; `tests/credits-reservation.test.js`, `billing-classification.test.js`,
`cost-model.test.js`, `plan-availability.test.js`, `payment-provider.test.js`,
`commercial-lifecycle.test.js`; `docs/payment-provider-interface.md`.

Rewritten: `src/lib/commerce/ledger.server.js`, `src/components/billing/BalanceCard.jsx`,
`PlanGrid.jsx`, `LedgerTable.jsx`, `src/components/admin/PlanEditor.jsx`, `SettingsForm.jsx`.

Edited: `src/lib/commerce/ledger.js`, `pricing.js`, `commerce-fns.js`, `admin-fns.js`,
`src/lib/server-fns.js`, `src/routes/_authed/billing.jsx`, `commerce.jsx`, `index.jsx`,
`src/lib/i18n/dictionary.js`, `docs/commercial-system.md`, `docs/remaining-work.md`.

## 5. Entities changed

| Entity | Change |
|---|---|
| `TokenAccount` | added `reserved`, `lifetime_refunded` |
| `TokenTransaction` | added `reserved_delta`, `reserved_after`, `available_after`; kinds `reserve`, `release`, `adjustment` |
| `PricingPlan` | added `promo_price_cents`, `promo_ends_at`, `available_from`, `available_until`, `visibility`, `eligibility`, `credit_valid_days` |
| `PlatformSettings` | added `cost_model`, `refund_failed_jobs`, `refund_cancelled_jobs`, `allow_negative_balance` |

No field was removed, no record was migrated, and all ten commercial entities were round-tripped
with a create and delete of a synthetic record, which was cleaned up.

## 6. Backend functions changed

- `queueRenderJob`: places a credit hold instead of charging up front; refuses a job when the
  available credits are short.
- `cancelRenderJob`: releases the hold immediately.
- `getProjectWorkspace`: reconciles terminal jobs, and only those, so a poll writes nothing while a
  job runs.
- `getBillingOverview`: returns credits (available, reserved, spent, refunded), packages filtered and
  priced by `planState`, and the payment readiness status.
- `createTokenOrder` / `validatePromoCode`: honour availability, promotional price and eligibility.
- `grantTokens`: goes through the adjustment path, which respects the negative-balance policy.
- `settleTestOrder`: re-checks promo usage limits at settlement.
- `getAdminCommerce`: adds credit totals, promo and referral reporting, payment status and a
  reconcile pass.
- New: `reconcileCredits`, `refundJobCredits`.
- Untouched: every worker API action, the claim filter, the lease, the lifecycle state machine, the
  diagnostic flow, storage administration, retention deletion gates.

## 7. Tests performed and exact results

```
node --test tests/*.test.js
tests 160   pass 160   fail 0
npm run build
vite build completed, exit 0
```

New this phase: `credits-reservation` 16, `billing-classification` 18, `cost-model` 11,
`plan-availability` 12, `payment-provider` 11, `commercial-lifecycle` 18 — 86 tests.
Previously existing 74 tests still pass unchanged.

Entity round trip: `TokenAccount` with `reserved`, a `reserve` row with `reserved_delta`, a `spend`
row with a negative reserved delta, a `PricingPlan` with promotional and availability fields, and a
`PlatformSettings` with `cost_model` — all accepted and deleted.

**Not tested:** any signed-in browser flow of the new screens, any real job hold or settlement, any
payment. The worker is paused, so no job can carry a hold in production.

## 8. Security issues found and handled

- Holds could have been placed for customers who never opted into charging. Fixed: reconciliation
  refuses to hold or settle while `enforce_token_balance` is off, but still releases or refunds an
  outstanding hold, so switching enforcement off never strands credits.
- Polling would have written on every tick. Fixed: only terminal jobs are examined.
- Promo limits could be exceeded between order creation and settlement. Fixed: re-checked at
  settlement, with the redemption marked rejected instead of the limit being passed.
- A refund could have been paid twice. Fixed: the refund key is derived from the job id.
- Remaining, low impact: no atomic multi-row posting, no rate limits on commerce functions, no
  uniqueness constraint on promo usage or one referral per invited customer.

## 9. Local engine requirements

Unchanged from the previous phase, and now with a consumer: the engine should report
`source_duration_seconds`, `analysis_seconds`, `model_calls`, `gpu_seconds`, `render_seconds`,
`output_duration_seconds` and `completed` in the job's `provenance.usage`. The cost model already
reads that shape and labels anything incomplete as an estimate. The incremental re-render contract,
hook line, edit report, caption styling acknowledgement and speaker-aware reframing are still
required for the editor features.

## 10. Payment provider requirements

A connected provider with business verification, a webhook signing secret, one adapter implementing
`createCheckout`, `verifyWebhook` and `parseEvent`, a public webhook route, settlement on the event
with key `event:<eventId>` and `order:<orderId>`, and refunds as reverse ledger entries. Ten steps
are listed in `docs/payment-provider-interface.md`.

## 11. Remaining incomplete features

Live payments and checkout, credit expiry enforcement, subscriptions, scheduled reconciliation,
email notifications, the finished-clip editor, the approval flow, per-customer rate limits, the two
concurrency constraints, and removal of the legacy upload fallback. See `docs/remaining-work.md`.

## 12. Features requiring owner approval

Package prices and credit allowances, credits per video, whether to charge at all
(`enforce_token_balance`), the refund policy for failed and cancelled jobs, whether credits should
expire, the payment provider, and the retention windows and live deletion. None were guessed.

## 13. Recommended next phase

1. Enter the real packages and prices, then switch charging on in a test workspace with a granted
   balance and run one real job to see a hold settle.
2. Connect a payment provider and implement one adapter plus its webhook, keeping test settlement
   for sandbox runs.
3. Agree the engine's usage report and the incremental re-render contract, then build the
   finished-clip editor and the approval flow on real capabilities.

## Status summary

- **Implemented and tested:** credit arithmetic, billing classification, cost model, package
  availability, provider contract, simulated lifecycle, all entity schemas, build.
- **Implemented, not exercised in a browser:** every new screen, the reconciliation calls, the hold
  in job creation, promo settlement guard, operator reporting.
- **Simulated:** order settlement and the whole commercial lifecycle.
- **Pending:** payments, credit expiry, subscriptions, scheduled reconciliation, email, the editor.
