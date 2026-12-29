# Second-account security test — owner vs. platform admin

A repeatable check that the only Samara Studio owner is `phil.samaraev@gmail.com`, and that a second
account holding the **platform admin** role is still treated as a customer.

## Accounts

| Account | Role | Expected in Samara Studio |
|---|---|---|
| `phil.samaraev@gmail.com` | platform admin | Full owner/admin |
| `206beats.main@gmail.com` | platform admin (deliberate) | Customer only |

The test account exists only to prove the role grants nothing. Invited 29 Dec 2026 with the
`admin` role on purpose. It is not on any allowlist, and no allowlist exists.

## What the rule is

`src/lib/admin.js` → `isOwner(user)`:

- the email comes from the authenticated session (`context.user` on the server), never from a body,
  a query parameter or a hidden field;
- it is trimmed and lowercased before comparison;
- an unverified address is refused where the platform exposes `is_verified`;
- the platform `role` is never read. There is no environment allowlist and no fallback.

Enforcement points: `requireOwner` (`src/lib/admin-middleware.js`) on every administrative server
function, `requireOwnerRoute` in the `beforeLoad` of every administrative route, `isOwner` in the
navigation, and the owner email in the entity rules that back administrative data.

## Procedure (needs a real sign-in)

Run signed in as `206beats.main@gmail.com`:

1. Header shows Create, Videos, Preferences, Jobs, Billing only. No Processing, Engine, Engine
   credentials, Storage, Commerce, Retention, Insights, Audit or Report link.
2. Repeat at desktop and mobile widths; open every dropdown and the account menu.
3. Open each of `/processing`, `/engine`, `/engine-credentials`, `/storage`, `/commerce`,
   `/retention`, `/insights`, `/audit`, `/report` directly by URL. Each must show not-found, never
   the page and never a loading shell that later fills with data.
4. Open `/billing`, create a project, upload a clip, queue an edit. Customer flows must work.
5. With the browser devtools open, call an administrative server function directly (for example
   `getProcessingOverview`, `getCommerceDashboard`, `runEngineRecovery`). Each must answer 403.
6. Read `PricingPlan`, `PlatformSettings`, `Order`, `TokenTransaction`, `EngineCredential`,
   `AuditLog`, `Worker` directly through the SDK. Each must be refused or return no rows.

Then signed in as `phil.samaraev@gmail.com`:

7. Every administrative link is present and every route in step 3 opens.

## Results observed so far

Real, from this session:

- Only `phil.samaraev@gmail.com` (platform admin, verified) existed before the test invite.
- The invite to `206beats.main@gmail.com` with the `admin` role was accepted by the platform
  (invitation id returned). The account appears in App Users only after the person accepts and sets
  a password, so it had no session at test time.
- `POST /api/public-routes/worker` without a token → `401 unauthorized`.
- `POST /api/public-routes/engine` without a token → `401 unauthorized`.
- `GET /api/public-routes/worker-audit` → `200`, public documentation that names secrets but
  contains no secret values. It is not an administrative surface.
- 328 automated tests pass, including the owner rule, every admin route, every admin server
  function and every entity rule. These are source-level assertions, not authenticated sessions.

Not yet observed: steps 1–7 above, because they require the test account's own sign-in. Credentials
and tokens must never be shared with the builder, so they are run by the owner or by the Testing
Agent while signed in.

## Limitations

- The app ignores the platform admin role; the Base44 dashboard does not. A platform admin can still
  manage app users and settings outside Samara Studio. Drop the `admin` role on the test account
  after testing if that matters.
- Entity rules compare the literal email, so they are case-sensitive at the storage layer. The
  server rule normalizes casing first, which is what every application path uses.
- An account with no `is_verified` field on its record falls back to the email alone rather than
  refusing the owner.

## Removing the test account

Delete `206beats.main@gmail.com` from App Users in the dashboard, or leave it as a regression
identity. It holds no records, no credits and no orders.
