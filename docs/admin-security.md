# Administrative authorization

Who may open Samara Studio administration, how that is enforced, what the audit found, and what the
tests prove.

Status: **implemented and tested** at the code level. Not verified against a live second account,
because the workspace currently has exactly one user, the owner.

## 1. The rule

Only the workspace operator may reach administration. "Operator" means:

1. the account carries the platform role `admin`, read from the session on the server by `auth.me()`;
2. and, when the optional allowlist `SAMARA_OWNER_EMAILS` is configured, its email is on that list.

Both conditions are required. The allowlist can only narrow access, never grant it: an allowlisted
address without the admin role is refused, and an admin whose address is missing from a configured
list is refused too. With the allowlist unset, every platform admin keeps access, which is what
prevents a typo in the configuration from locking the owner out of their own studio.

## 2. Where the decision is made

Three layers, in this order, all server-side except the first:

| Layer | File | What it does |
|---|---|---|
| Route guard | `src/lib/adminGuard.js` → `beforeLoad` on each admin route | runs before the page renders; a non-operator gets `notFound()` |
| Server function gate | `src/lib/admin-middleware.js` → `requireOperator` | after `requireUser`, refuses with **403** and no data |
| Data layer | entity `rls` in `base44/entities/*.jsonc` | a customer cannot read or write the record even with a token |

The route guard is convenience: it stops a page from rendering and avoids confirming that an admin
area exists. It is not the security boundary, because the allowlist is a server secret the browser
cannot read. The middleware is the boundary, and the entity rules are the last line.

`isOperator()` in `src/lib/admin.js` is pure and shared, so the route, the middleware and the tests
cannot drift apart.

## 3. Coverage

Every administrative server function carries `requireUser, requireOperator` (29 functions):

- **Commerce**: `getAdminCommerce`, `savePlatformSettings`, `savePricingPlan`, `savePromoCode`,
  `grantTokens`, `settleTestOrder`, `getInsights`, `listAuditLog`, `reconcileCredits`, `refundJobCredits`
- **Processing**: `getProcessingOverview`, `setWorkerPaused`, `retryJob`, `saveWorkerConfig`,
  `queueDiagnosticJob`, `runTestWorkerStep`
- **Engine**: `getEngineOverview`, `getAttemptDetail`, `runEngineRecovery`
- **Engine credentials**: `getEngineCredentials`, `generateEngineCredential`, `verifyEngineCredential`,
  `revokeEngineCredential`
- **Retention**: `getRetentionOverview`, `recordRetentionRun`
- **Storage**: `getStorageOverview`, `saveStorageSettings`, `testStorageConnection`, `sweepUploadSessions`

Every administrative route carries `beforeLoad: requireOperatorRoute` (`/commerce`, `/engine`,
`/engine-credentials`, `/processing`, `/storage`, `/retention`, `/insights`, `/audit`, `/report`).

Customer functions keep `requireUser` only, and stay scoped to the caller: `cancelOwnOrder` compares
`order.user_id` with the session user, the billing overview reads only the caller's own orders,
transactions and referrals.

## 4. What the audit found

Fixed:

1. **Admin pages rendered for any signed-in user.** The nine admin routes had no route guard, so a
   customer who typed `/commerce` got the page shell and an error from the server function. No record
   was returned, but the page and its labels rendered. Now the route refuses before rendering and
   shows the not-found screen. The build report was also reachable by customers and linked in their
   navigation; it now sits with the admin destinations.
2. **The owner allowlist did not exist.** Access rested entirely on the platform role, so any second
   account invited as an admin would have had full commercial control. Now an optional server-side
   allowlist can pin administration to named addresses.
3. **Two sources of truth for "admin".** Each module had its own inline role check. They all agreed,
   but nothing guaranteed that a new function would get one. The middleware now applies uniformly, and
   a test asserts every admin export carries it.

Already correct, and left alone:

- Entity rules: `PricingPlan`, `PlatformSettings`, `Order`, `TokenAccount`, `TokenTransaction`,
  `PromoCode`, `PromoRedemption`, `Referral`, `AuditLog`, `EngineCredential`, `RetentionRun`, `Worker`,
  `WorkerLog`, `ProcessingAttempt`, `StorageSettings` are all admin-only for read and write.
- Customer records (`Project`, `RenderJob`, `MediaAsset`, `UploadSession`, `ProjectVersion`) are
  owner-or-admin.
- Every admin function already required a signed-in caller and re-checked the role in the handler.
- Admin navigation was already hidden by role. It was never the control, and it is not treated as one.

## 5. What a customer cannot do

- Open an admin URL: `notFound()` before render.
- Manipulate a route parameter: no admin route takes a parameter that widens access.
- Call an admin server function directly: 403 before any record is read.
- Read an admin entity with their own token: entity rules refuse it.
- Change a price, grant credits, read audit logs or engine credentials: all behind the gate.
- Reach another customer's project, job, asset or version: entity rules scope them by creator.

## 6. Tests

`tests/admin-authorization.test.js`, 11 tests, all passing:

1. the role is required and the allowlist only narrows it (including a case-insensitive match);
2. an empty or malformed allowlist never locks the owner out;
3. every admin route imports the guard and declares `beforeLoad`;
4. customer pages are not gated as admin;
5. all ten commerce functions carry the operator middleware;
6. engine, credentials, retention, storage, processing and recovery are operator-only;
7. customer functions keep `requireUser` and stay caller-scoped;
8. the gate reads `context.user` and answers 403, never a browser value;
9. fifteen admin entities are admin-only for read and write;
10. five customer entities stay creator-scoped and still let the operator in;
11. admin navigation is conditional on the operator check.

These are source-level and unit-level assertions, which is what makes them repeatable. They are not a
live penetration test: there is no second account in the workspace to log in with.

## 7. Manual steps

- **Nothing is required.** The owner already holds the `admin` role, and with no allowlist configured
  the role is the whole rule.
- **Optional hardening**: set the secret `SAMARA_OWNER_EMAILS` to one or more owner addresses
  (comma-separated). From then on, administration also requires a matching address. Test it before
  relying on it: if the list is wrong, administration is refused for everyone, and the secret must be
  corrected to recover.
- Never invite a customer as `admin`. Invite customers as `user`.
