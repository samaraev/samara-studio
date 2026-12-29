# Administrative authorization

Who may open Samara Studio administration, how that is enforced, and what the tests prove.

**The rule: `phil.samaraev@gmail.com` is the only account that sees or uses owner administration.
Every other account, including one holding the platform `admin` role, is a customer.**

Status: implemented and tested at the code and data level. Not verified against a live second
account, because the workspace has exactly one user.

## 1. The rule

Administration is allowed when the authenticated session's email equals `phil.samaraev@gmail.com`.

- The email is compared after trimming whitespace and lowercasing, so casing and stray spaces cannot
  change the answer.
- The email comes from the platform's user record for the session (`auth.me()` on the server), never
  from a request body, a query parameter, a header or a client-side store.
- The platform's verification flag (`is_verified`) is honoured where the record carries it: an
  unverified address is refused even if it matches.
- The platform `admin` role is **not** consulted. A second administrator is a customer.
- There is no allowlist, environment variable or fallback. Nothing widens access beyond that address.

## 2. Where the decision is made

One function, `isOwner(user)` in `src/lib/admin.js`, pure and shared. Four layers use it:

| Layer | File | What it does |
|---|---|---|
| Navigation | `src/components/shell/AppShell.jsx` | renders admin links only for the owner |
| Route guard | `src/lib/adminGuard.js` → `beforeLoad` on each admin route | runs before render; anyone else gets `notFound()` |
| Server function gate | `src/lib/admin-middleware.js` → `requireOwner` | after `requireUser`, refuses with **403** and no data |
| Data layer | entity `rls` in `base44/entities/*.jsonc` | a non-owner cannot read or write the record even with a token |

The navigation and the route guard are presentation: they stop a page from rendering and avoid
confirming that an admin area exists. The middleware is the security boundary for functions, and the
entity rules are the boundary for direct data access. The same rule is applied at all four, from the
same function, so they cannot drift apart.

## 3. Coverage

Every administrative server function carries `requireUser, requireOwner` (29 functions):

- **Commerce**: `getAdminCommerce`, `savePlatformSettings`, `savePricingPlan`, `savePromoCode`,
  `grantTokens`, `settleTestOrder`, `getInsights`, `listAuditLog`, `reconcileCredits`, `refundJobCredits`
- **Processing**: `getProcessingOverview`, `setWorkerPaused`, `retryJob`, `saveWorkerConfig`,
  `queueDiagnosticJob`, `runTestWorkerStep`
- **Engine**: `getEngineOverview`, `getAttemptDetail`, `runEngineRecovery`
- **Engine credentials**: `getEngineCredentials`, `generateEngineCredential`, `verifyEngineCredential`,
  `revokeEngineCredential`
- **Retention**: `getRetentionOverview`, `recordRetentionRun`
- **Storage**: `getStorageOverview`, `saveStorageSettings`, `testStorageConnection`, `sweepUploadSessions`

Every administrative route carries `beforeLoad: requireOwnerRoute` (`/commerce`, `/engine`,
`/engine-credentials`, `/processing`, `/storage`, `/retention`, `/insights`, `/audit`, `/report`).

Every handler that used to re-check the role now re-checks the owner email, through the same function.

Entity rules: `PricingPlan`, `PlatformSettings`, `Order`, `TokenAccount`, `TokenTransaction`,
`PromoCode`, `PromoRedemption`, `Referral`, `AuditLog`, `EngineCredential`, `RetentionRun`, `Worker`,
`WorkerLog`, `ProcessingAttempt`, `StorageSettings` answer only to the owner email on read, create,
update and delete. `Project`, `RenderJob`, `MediaAsset`, `UploadSession` and `ProjectVersion` stay
scoped to `created_by_id`, with the owner email as the only other identity allowed in, replacing the
old `role: admin` branch.

Customer functions keep `requireUser` only and stay scoped to the caller: `cancelOwnOrder` compares
`order.user_id` with the session user, and the billing overview reads only the caller's own orders,
transactions and referrals. None of them was changed.

## 4. What the audit found

1. **Access rested on the platform role.** Any second account invited as an `admin` had full
   commercial control, pricing and credit grants included. The role is no longer consulted.
2. **An optional allowlist could not satisfy "exclusive".** With the secret unset it admitted every
   platform admin. It is removed entirely, not merely left unconfigured.
3. **Role checks were duplicated in five modules.** They all agreed, but nothing guaranteed a new
   function would get one. All of them now call `isOwner`.
4. **Entity rules still admitted the `role: admin` branch.** A second administrator could read
   orders, ledgers, credentials, audit logs and every customer's project directly with their token,
   bypassing the UI and the functions. All twenty entities now answer to the owner email.
5. **The build report was linked in customer navigation.** It moved into the owner destinations and
   is guarded like the rest.

## 5. What a non-owner cannot do

- See an admin link, menu entry, panel or dashboard shortcut: they are not rendered at all, not
  rendered disabled.
- Open an admin URL: `notFound()` before render.
- Call an admin server function directly: 403 before any record is read.
- Read or write an admin entity with their own token: the rules refuse it.
- Read another customer's project, job, asset or version: the creator rule still applies.
- Reach the same as the owner by being an `admin`: the role is ignored everywhere.

## 6. Tests

`tests/admin-authorization.test.js`, 13 tests, plus the credential-guard test in
`tests/engine-credentials.test.js`. All passing.

1. the configured owner is exactly one address, normalized on comparison;
2. only the owner email is authorized, including casing and whitespace variants, and near-misses
   (`…gmail.com.evil.com`, `+alt`, another admin) are refused;
3. a missing session or a missing email is refused;
4. an unverified owner address is refused where verification is exposed;
5. no allowlist, environment variable or role fallback exists;
6. no role-based administrative check survives anywhere in the app;
7. every admin route imports the guard and declares `beforeLoad`;
8. customer pages are not gated as owner;
9. all ten commerce functions carry the owner middleware;
10. engine, credentials, retention, storage, processing and recovery are owner-only;
11. customer functions keep `requireUser` and stay caller-scoped;
12. the gate reads `context.user` and answers 403, never a request value;
13. fifteen admin entities are owner-only for read and write, and no `role: admin` remains;
14. five customer entities stay creator-scoped and admit the owner email only;
15. admin navigation is conditional on the owner check.

## 7. Limits

- **No second account was tested.** The workspace has one user, so "another platform administrator is
  refused" is proven at the rule and source level, not by logging in as a second account. To prove it
  live, invite a second address as `admin` and confirm it sees a customer interface.
- Entity rules are declarative. They follow the documented `user_condition` attribute comparison on
  the user's email; they were verified by reading the stored schema, not by issuing a request as a
  non-owner.
- If the owner's address ever changes, `OWNER_EMAIL` in `src/lib/admin.js` and the twenty entity
  files must change together. One test fails loudly if the entity files and the constant disagree.
- Never invite a customer as `admin`. It now grants nothing, but it is still a misleading label.
