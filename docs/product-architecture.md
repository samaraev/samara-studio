# Samara Studio — product architecture

Last updated: 29 December 2026. This describes the application as it exists in code, not as planned.

## Layers

```
Browser (React 19, TanStack Start, Tailwind)
  ├─ customer routes: /, /create, /projects/new, /projects/$id, /editor/$id,
  │                   /jobs, /billing, /preferences, /report
  ├─ operator routes: /processing, /storage, /retention, /commerce, /insights, /audit
  └─ server functions (RPC, requireUser)
        ├─ project, media, editor, job functions      src/lib/server-fns.js
        ├─ storage plane                              src/lib/storage-fns.js
        ├─ commerce (wallet, orders, promo, referral) src/lib/commerce-fns.js
        ├─ operator administration + analytics        src/lib/admin-fns.js
        └─ delivery retention                         src/lib/retention-fns.js

Backend services
  ├─ Base44 entities (control plane: users, projects, jobs, money, audit)
  ├─ Tigris object storage (bytes: uploads and renders, presigned only)
  └─ worker API v5  POST /api/public-routes/worker   (untouched this pass)
```

Two rules hold everywhere:

1. **The browser never decides anything that costs money or grants access.** Token balances, order
   totals, promo validity, retention eligibility and download counts are computed server-side.
2. **Large bytes never pass through a server function.** Uploads and renders move between the
   browser or the worker and Tigris using short-lived presigned URLs.

## Customer journey and the real status behind it

| Stage the customer sees | Backed by |
|---|---|
| Project created | `Project` record, `status: draft` |
| Upload started / in progress / completed | `UploadSession` (`pending` → `completed`), real part progress in the browser |
| Source verified | Server HEAD against the bucket, size match, clip policy (`src/lib/clips/requirements.js`) |
| Job queued | `RenderJob` created, `status: queued` |
| Analysing / rendering / uploading / cleaning | The same `RenderJob.status`, written by the worker |
| Delivered | `Project.preview_uri` set by the worker's `complete`, `RenderJob.status: completed` |
| Download | Signed URL plus `recordDeliveryDownload`, which HEADs the object first |
| Expiry | `src/lib/storage/retention.js`, shown on the project page |

There is no fabricated progress: every percentage comes from `RenderJob.progress`.

## Entities

Existing: `Project`, `MediaAsset`, `RenderJob`, `ProjectVersion`, `UploadSession`, `StorageSettings`,
`Worker`, `WorkerLog`, `User`.

Added this pass (all admin-only at the database level; customers reach their own rows through
server functions that filter by the signed-in user id):

| Entity | Purpose |
|---|---|
| `PlatformSettings` | Singleton commercial and retention configuration |
| `TokenAccount` | Balance, lifetime totals, referral code per customer |
| `TokenTransaction` | Authoritative ledger, one row per balance movement |
| `PricingPlan` | Configurable token bundles; prices are set by the owner |
| `Order` | Purchase record, `pending` until payment exists |
| `PromoCode` | Percentage, fixed or bonus-token codes with limits |
| `PromoRedemption` | Which customer used which code, on which order |
| `Referral` | Invite, qualifying order, reward state |
| `AuditLog` | Every operator action that changes money, credit or delivery |
| `RetentionRun` | Dry run and deletion history for deliveries |

`Project` also gained `last_downloaded_at` and `download_count`.

## Server functions added

`getBillingOverview`, `validatePromoCode`, `createTokenOrder`, `cancelOwnOrder`,
`applyReferralCode`, `previewPromo` (customer commerce);
`getAdminCommerce`, `savePlatformSettings`, `savePricingPlan`, `savePromoCode`, `grantTokens`,
`settleTestOrder`, `getInsights`, `listAuditLog` (operator);
`getRetentionOverview`, `recordRetentionRun` (operator retention);
`recordDeliveryDownload` (customer delivery).

`listWorkspace` now also returns the wallet and project buckets; `queueRenderJob` can charge tokens
when enforcement is switched on.

## Design system

Unchanged tokens in `src/index.css` (dark, one amber accent). New screens reuse the existing
surface, hairline and mono-num utilities, so the new pages sit inside the product rather than beside
it. Every new page is bilingual through a local copy table keyed on the active language, and the
navigation labels live in the shared dictionary.

## What is deliberately absent

- No payment provider, so no checkout and no charge.
- No incremental re-render editor, because the engine has no contract for it.
- No email sending, because nothing has been verified end to end with the worker paused.
- No automatic deletion of deliveries.
