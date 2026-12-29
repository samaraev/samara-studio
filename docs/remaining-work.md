# Remaining work

Status labels: **done and tested** · **built, not integration-tested** · **partial** · **planned**.

## Done and tested

- Source policy for uploads (10 GB, 15 s to 60 min, 720p short side, 10 clips, 2 concurrent) with
  13 unit tests, enforced in the browser and on the server.
- Delivery retention rules and planner (18 unit tests), configurable windows.
- Token ledger arithmetic and idempotency (10 unit tests).
- Pricing and promotion rules (13 unit tests).
- All ten new entity schemas, exercised with a create/delete round trip.
- Production build clean; full suite 79 passing.

## Built, not integration-tested (needs a signed-in browser session)

- `/billing`: balance, bundles, promo entry, orders, ledger, referral code and referral status.
- `/commerce`: settings, bundles, promo codes, orders with test settlement, token grants, audit.
- `/retention`: scan, dry run, run history. Deletion is blocked by design.
- `/insights`: real aggregates for customers, projects, jobs, commerce and storage.
- Dashboard wallet card, project buckets and delivery deadline.
- `recordDeliveryDownload` through the UI, which needs a real delivery in Tigris.
- Token charging in `queueRenderJob`, which only runs when enforcement is switched on.

## Partial

- **Payments.** Order model, totals, promo application, test settlement and audit exist. No provider,
  no checkout, no webhook. Requires the owner's provider choice.
- **Customer administration.** Operators can see token accounts and credit them, and can see all
  projects, jobs and storage. There is no single customer detail page, no role management and no
  user invitation flow in the new screens (invitations remain a platform feature).
- **Review interface.** The project page shows the delivered video, the transcript and an adjustment
  request that re-runs the edit. There is no approval step, no per-caption correction and no
  cut-by-cut review, because the engine returns none of that yet.
- **Notifications.** Activity is derived from real job records on the dashboard. No email is sent and
  no email template exists.

## Planned

1. Payment provider integration with signed webhooks, replay protection and refunds as reverse
   ledger entries.
2. Email notifications (delivery ready, delivery expiring, payment settled) once the worker produces
   a verified delivery.
3. Incremental re-render editor on the finished clip: cover frame, caption word deletion, trim,
   overlay.
4. Hook line returned by the engine and shown for review.
5. Speaker-aware reframing, dynamic zoom, captions and effects honoured by the renderer.
6. Scheduled retention sweep with an operator-reviewed dry run each time.
7. Per-customer rate limits on commerce functions.
8. Removal of the legacy Base44 private-storage upload fallback.
9. Customer account page: profile, language, deletion request, invoice history.
10. Subscriptions, if the product needs a recurring tier.

## Needs the owner's decision

- **Prices and bundles.** No bundle exists yet. Prices must be entered in `/commerce`; none were
  invented.
- **Tokens per video.** Defaults to 1. Confirm the real figure.
- **Switch on token enforcement.** Only after balances exist, otherwise customers are blocked.
- **Retention windows.** 14 days and 72 hours are implemented as the proposed defaults.
- **Switch on live deletion.** Off. Requires an explicit decision and a reviewed dry run.
- **Payment provider.** Stripe, Wix Payments/Base44 Payments or PayPal.
- **Brand and copy** for the commercial pages, if the studio wants different wording.
