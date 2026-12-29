# Security review

Reviewed this pass: the new commercial plane, the retention dashboard, the delivery download path
and the token charge in job creation. The worker API authentication was reviewed but not changed.

## Access control

- **Operator routes and functions.** Every administrative server function re-checks
  `context.user.role === "admin"` on the server (`adminOnly` in `admin-fns.js` and
  `retention-fns.js`). The navigation only hides links; it is not the gate.
- **Customer records.** The new entities (`TokenAccount`, `TokenTransaction`, `Order`, `Referral`,
  `PromoRedemption`, `PricingPlan`, `PromoCode`, `PlatformSettings`, `AuditLog`, `RetentionRun`) are
  **admin-only at the database level**. Customers never read them directly: every customer read or
  write goes through a server function that filters by `context.user.id` taken from the verified
  session. A customer cannot reach another customer's wallet, orders or referrals by changing an id
  in a request.
- **Order ownership.** `cancelOwnOrder` compares `order.user_id` with the signed-in user before any
  change, and only a `pending` order can be cancelled.
- **Delivery download.** `recordDeliveryDownload` reads the project through the caller's own client,
  so row-level security decides visibility first, and it only records a delivery that belongs to that
  project.
- **Retention.** The overview and every run are operator-only. A deletion run additionally requires
  the global switch to be on and an explicit confirmation in the same request.

## Trust boundaries

- No price, token amount, discount or balance is accepted from the browser. `createTokenOrder`
  reads the plan and the promo code server-side and computes totals with the tested rules in
  `src/lib/commerce/pricing.js`.
- `previewPromo` accepts a price from the caller, but it writes nothing and grants nothing; it is a
  display preview only.
- `grantTokens` accepts a target user id, but only an operator can call it and every call is written
  to the audit log with the actor, amount and result.
- The token charge in `queueRenderJob` uses the server-side setting and a server-side balance check,
  and posts the ledger row with `spend:job:<jobId>` so a retried request cannot charge twice.
- Payment status is never taken from the browser: there is no payment path yet, and settlement is an
  operator action recorded in the audit log.

## Credentials and exposure

- No new secret is read anywhere. `WORKER_TOKEN`, `WORKER_ID` and the `S3_*` values remain
  server-only and are never returned to a browser or written to a log.
- Object access stays presigned and short-lived; the new screens never build a bucket URL.
- No card data is collected, stored or transmitted, because no payment provider is connected.

## Issues found and their state

| Issue | State |
|---|---|
| Commercial data would have been open to any signed-in user if stored as plain entities | Fixed: admin-only RLS, server-mediated access |
| A refused source could stay in the bucket and consume an allowance | Fixed: refused objects are deleted and the session closed as failed |
| A failed download could have extended retention | Fixed: recording requires a successful HEAD |
| Cleanup could have counted a completion twice | Fixed in the earlier lifecycle pass; unchanged here |
| Live deletion could be triggered accidentally | Mitigated: two independent gates, dry run by default, every attempt audited |
| Promo `max_uses` is incremented without an atomic counter | Open, low impact: a concurrent double-settle could exceed the limit by one. Needs a provider-side transaction or a uniqueness constraint |
| One referral per invited customer is enforced by a query, not a database constraint | Open, low impact: a simultaneous double submit could create two pending rows; the reward itself is idempotent, so tokens cannot be granted twice |
| No rate limiting on commerce server functions | Open: relies on platform limits. Worth adding per-customer throttling before launch |
| Legacy 90 MB Base44 private upload fallback | Open: inactive while Tigris is configured, contradicts the storage policy, should be removed |

## Recommendations before launch

1. Connect a payment provider and verify every webhook signature with replay protection.
2. Add per-customer rate limiting to order creation, promo validation and referral application.
3. Add a uniqueness constraint or a lock on `PromoCode.uses` and on one referral per invited user.
4. Turn token enforcement on only after bundles exist and balances have been granted.
5. Keep retention deletion off until a dry run has been reviewed against real deliveries.
