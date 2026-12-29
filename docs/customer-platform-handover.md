# Customer platform handover

Last updated: 29 December 2026, second pass.
Application: https://samara-edit-flow.base44.app

Production safety: worker `samara-win-01` stayed paused, job `6b32cb36072ae96e4784e085` stayed
queued at attempts 0, project `test 1` was not touched, no job was created, claimed or processed, no
customer media was uploaded or deleted, and no live payment or deletion was activated.

---

## 1. What was inspected

Every page and route under `src/routes` (customer and operator), the shell and navigation, all
existing entities, all server functions, the storage service and its SigV4 client, the upload path
and direct-upload helper, the worker route and its pure helpers, the retention module, the i18n
dictionary and provider, the existing tests, and the previous handover.

## 2. What already worked

Registration, sign-in, password recovery, the auth gate, project creation, resumable multipart
upload to Tigris with real progress, the clip policy at session creation and completion, job queueing
with duplicate protection, live status polling, the preview player, signed download, project
history, version restore, the advanced timeline editor, worker and storage administration, the
Worker API audit page, and the diagnostic panel.

## 3. What changed in this pass

- Commercial plane: token accounts, an authoritative ledger, bundles, orders, promo codes,
  redemptions, referrals, platform settings, audit log.
- Operator retention dashboard with a live scan, dry run and run history; deletion implemented but
  doubly gated and off.
- Business overview with real aggregates.
- Customer billing page and a token card on the dashboard.
- Operator commerce console.
- Token charging at job creation, behind a switch that is off by default.
- Documentation set: `product-architecture`, `worker-api-integration`, `storage-and-retention`,
  `commercial-system`, `security-review`, `remaining-work`, and this report.

## 4. Files modified

Added entities: `PlatformSettings`, `TokenAccount`, `TokenTransaction`, `PricingPlan`, `Order`,
`PromoCode`, `PromoRedemption`, `Referral`, `AuditLog`, `RetentionRun`.

Added logic: `src/lib/commerce/pricing.js`, `src/lib/commerce/ledger.js`,
`src/lib/commerce/ledger.server.js`, `src/lib/commerce-fns.js`, `src/lib/admin-fns.js`,
`src/lib/retention-fns.js`, `src/lib/retention/plan.js`.

Added screens and components: `src/routes/_authed/billing.jsx`, `commerce.jsx`, `retention.jsx`,
`insights.jsx`; `src/components/billing/{BalanceCard,PlanGrid,LedgerTable,OrderList}.jsx`;
`src/components/admin/{SettingsForm,PlanEditor,PromoEditor,OrderTable,InsightGrid}.jsx`;
`src/components/retention/RetentionTable.jsx`.

Modified: `src/lib/server-fns.js` (wallet and buckets in `listWorkspace`, token charge in
`queueRenderJob`), `src/lib/storage/retention.js` (configurable windows, defaults unchanged),
`src/lib/i18n/dictionary.js` (navigation labels), `src/components/shell/AppShell.jsx` (navigation),
`src/routes/_authed/index.jsx` (token card and project buckets).

Added tests: `tests/commerce-pricing.test.js`, `tests/token-ledger.test.js`,
`tests/retention-plan.test.js`.

## 5. Database entities changed

Ten new entities, all admin-only at the database level. `Project` gained `last_downloaded_at` and
`download_count` in the previous pass; nothing was removed from any entity. No records were created,
edited or deleted, apart from a synthetic round trip that was cleaned up immediately.

## 6. Backend functions changed

Customer: `getBillingOverview`, `validatePromoCode`, `previewPromo`, `createTokenOrder`,
`cancelOwnOrder`, `applyReferralCode`, `recordDeliveryDownload`.

Operator: `getAdminCommerce`, `savePlatformSettings`, `savePricingPlan`, `savePromoCode`,
`grantTokens`, `settleTestOrder`, `getInsights`, `listAuditLog`, `getRetentionOverview`,
`recordRetentionRun`.

Modified: `listWorkspace`, `queueRenderJob`.

Untouched: every worker API action, `cancelRenderJob`, `retryJob`, `setWorkerPaused`,
`runTestWorkerStep`, `queueDiagnosticJob`, project and media deletion, editor save and versioning,
storage administration.

## 7. Tests performed and exact results

```
node --test tests/*.test.js
tests 79   pass 79   fail 0
```

- `commerce-pricing.test.js`: 13 pass — normalisation, percentage, cap at subtotal, fixed, token
  bonus, expired, used up, per-customer limit, first-order-only, inactive, unknown, no code, money
  formatting, price per token.
- `token-ledger.test.js`: 10 pass — sign from kind, classification, credit, spend, no negative
  balance, exact spend, zero and unknown refused, affordability, idempotency key, reversed ignored.
- `retention-plan.test.js`: 12 pass — key extraction, no delivery, 14-day expiry, fresh kept,
  72-hour window both sides, reset on a later download, active job blocks, unknown date kept, legacy
  file not actionable, reclaimable only counts actionable, custom windows, deletion never enabled by
  default.
- Existing suites unchanged: `clip-requirements` 13, `retention` 6, `storage` 7, `worker-claim` 6,
  `worker-lifecycle` 12.
- `npm run build`: clean, exit 0.
- Entity smoke test: all ten new entities accepted a create and a delete; nothing was left behind.

Not tested: any signed-in browser flow of the new pages, any upload or download, the token charge,
and any worker interaction. The worker is paused by design.

## 8. Security issues discovered

Commercial data had to be kept out of customer reach, which drove the admin-only entity model with
server-mediated access. Two concurrency gaps remain (promo use counter, one referral per invited
customer) and there is no per-customer rate limiting yet. Full list in `security-review.md`.

## 9. Local engine requirements

An incremental re-render contract, a hook line on the result, an edit report (what was cut and why),
caption styling acknowledgement, speaker-aware reframing, and machine-readable source rejections.
Details in `worker-api-integration.md`.

## 10. Payment provider requirements

A connected provider with business verification, server-side checkout, a signature-verified webhook
with replay protection, settlement on the webhook only (idempotent on `order:<id>`), and refunds as
reverse ledger entries. Details in `commercial-system.md`.

## 11. Remaining incomplete features

Payments, email notifications, the finished-clip editor, the approval/review flow, scheduled
retention, subscriptions, a customer detail page, and removal of the legacy upload fallback.
See `remaining-work.md` for the labelled list.

## 12. Features requiring owner approval

Prices and bundles, tokens per video, switching token enforcement on, retention windows, live
deletion, and the choice of payment provider. None of these were guessed.

## 13. Recommended next phase

1. Choose and connect the payment provider, then build checkout and the signed webhook on top of the
   order model that already exists.
2. Agree the incremental re-render contract with the engine, then build the finished-clip editor and
   the approval flow on real capabilities.
3. Add per-customer rate limits and the two concurrency constraints.
4. Run the first genuine end-to-end job once the worker is unpaused, which is the only way to verify
   delivery, download tracking and retention against real objects.

## Status summary

- **Fully implemented and tested:** policy, retention, ledger and pricing logic; entity schemas;
  build.
- **Implemented, not integration-tested:** every new screen and server function, token charging,
  dry-run recording.
- **Partially implemented:** payments, customer administration, review flow, notifications.
- **Planned only:** email, incremental editor, hook line, subscriptions, scheduled retention.
