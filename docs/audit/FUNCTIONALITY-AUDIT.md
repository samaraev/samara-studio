# Samara Studio — Functionality Audit

**Date:** 29 December 2026 · **Scope:** every customer and owner surface in the app, plus the domain logic behind them.
**Method:** route and component inspection, server-function review, domain-module review, and the test suite (361 tests, all passing).
**Companion document:** `INFRASTRUCTURE-AUDIT.md`.

**Legend:** ✅ works · ⚠️ works with a caveat · ⛔ not connected / blocked · ❓ unverified end to end

---

## 1. What a customer can actually do today

| Step | State | Notes |
| --- | --- | --- |
| Sign up, verify by code, sign in | ✅ | Platform auth; 5 auth routes, MFA supported |
| Reset a password | ⚠️ | App flow works; delivery depends on the platform's own mail, no app email provider |
| See the dashboard with projects, credits and activity | ✅ | Server-rendered per-user read; wallet read server-side, never guessed |
| Create a video: upload → preferences → produce | ⚠️ | The whole flow exists; the final step needs the owner's Windows machine to be online |
| Upload footage with progress and resume | ✅ | Multipart through the storage plane; abandoned sessions are swept |
| Adjust editing preferences | ✅ | Panel appears automatically after a validated upload; every value validated server-side and normalised |
| See the credit cost before starting | ✅ | Authoritative quote from the ledger: cost, balance, reserved, remaining, shortfall |
| Start an AI edit | ✅ | Queues an `ai_edit` job with a frozen settings snapshot |
| Watch processing progress | ✅ | Real stage and percentage from the job, never a simulated bar |
| Review the AI proposal | ✅ | Hook, selected segments, removed material, captions, alternatives |
| Request changes | ✅ | Typed requests (hook / restore / captions / free text) tied to a proposal version |
| Approve the proposal | ✅ | Approval is version-bound; a superseded proposal cannot be approved |
| Render the final video | ⚠️ | Gated on approval; requires the machine and a clean previous job |
| Watch and download the result | ⚠️ | Signed URL, download counted; verified against the storage plane |
| Edit manually in the advanced editor | ✅ | Own multi-track implementation, 2,140 lines of editor code |
| Buy credits | ⛔ | Packages, promo codes, referrals and orders all work; **no payment provider**, so an order is saved `pending` and settled manually |
| Receive an email notification | ⛔ | In-app only |

**The honest one-liner:** a customer can go from upload to a finished video if the owner's machine is running; they cannot pay for it or be emailed about it.

---

## 2. Customer surfaces

| Route | Purpose | State |
| --- | --- | --- |
| `/` (dashboard) | Projects, wallet, pending reviews, notifications, recent orders | ✅ |
| `/create` | Upload → preferences → produce, resumable by `?project=` | ⚠️ needs the machine |
| `/projects/new` | Project creation form (mode, aspect, content type) | ✅ |
| `/projects/$projectId` | Project workspace: media, output, progress, adjustments, transcript, versions, provenance | ✅ |
| `/editor/$projectId` | Advanced timeline editor | ✅ |
| `/review/$projectId` | Proposal review, revisions, approval | ✅ |
| `/billing` | Packages, promo, referral, ledger, orders | ⚠️ checkout not connected |
| `/preferences` | Account-level editing defaults | ✅ |
| `/jobs` | Job list (operator-flavoured, but customer-visible) | ⚠️ see note |

**Note on `/jobs`:** the page is reachable by customers and shows queue information. It is filtered by access rules, so no other customer's data leaks, but the framing is operator-oriented. Worth reviewing if the customer-facing story should stay strictly about their own videos.

---

## 3. Owner surfaces

All nine routes are guarded twice — route-level and server-side — and the navigation hides them from customers.

| Route | Purpose | State |
| --- | --- | --- |
| `/processing` | Machine status, queue, logs, recovery, diagnostics, model settings | ✅ |
| `/engine` | Engine telemetry, attempt completeness, cost basis | ✅ |
| `/engine-credentials` | Generate, verify, activate, revoke engine tokens | ✅ |
| `/storage` | Bucket status, usage, limits, connection test, abandoned-upload sweep | ✅ |
| `/commerce` | Plans, promo codes, orders, credits, reports | ✅ |
| `/retention` | Dry-run and delete passes over expired media | ✅ |
| `/insights` | Business aggregates | ✅ |
| `/audit` | Pre-install audit and worker API document | ✅ |
| `/report` | Build report: what is integrated, working, pending, simulated | ✅ |

The owner tooling is unusually complete for a product at this stage: recovery, reconciliation, credential rotation and retention are all first-class screens rather than scripts.

---

## 4. Domain logic

### 4.1 Credits and commerce

- Ledger with kinds for purchase, spend, refund, reserve, release, adjustment, admin credit/debit, promo, referral and signup bonus.
- **Reservation model:** credits are held when a job is queued and settled only on verified completion; a failed or cancelled job costs nothing.
- Idempotency keys on every posting; reversed entries are excluded from totals.
- A configurable cost model with flat and usage-based modes, and an explicit distinction between *measured* and *estimated* usage.
- Promo limits per customer, first-order-only rules, referral qualification and reward.
- **Reconciliation on read:** opening a project or the processing dashboard settles or releases terminal jobs, so a crash cannot leave credits held forever.

State: ✅ logic and tests; ⛔ no money enters the system because no provider is connected.

### 4.2 Review lifecycle

- Proposals are immutable, versioned snapshots written server-side by the worker.
- Revisions reference a specific proposal version; approval targets the current one only.
- A superseded proposal cannot be approved, and a final render is refused while a proposal awaits review — so an unapproved cut can never be rendered or billed.

State: ✅ logic and tests; ❓ not exercised against the real engine.

### 4.3 Engine telemetry and recovery

- Contract v2 with attempt-level telemetry, completeness scoring and cost basis.
- Duplicate and replayed reports are detected and ignored.
- Accepted attempts are recovered after a restart; recovery is idempotent and never rewrites settled entries.

State: ✅ logic and tests; ❓ no real Rust client has ever reported.

### 4.4 Editing settings

- Versioned settings with server-side validation and normalisation.
- A snapshot is frozen onto each job, so changing preferences cannot alter a running or historical job.
- Capability flags distinguish options the engine actually supports from planned ones, and planned options are neutralised rather than silently accepted.

State: ✅ logic and tests; ❓ the worker's consumption of the snapshot has not been demonstrated.

### 4.5 Retention

- Configurable windows: undownloaded days, hours after download, deletion enable switch.
- Dry-run mode, byte accounting, per-run record, and storage deletion that follows the object.

State: ✅ logic and tests; ❓ never run against a real bucket at scale.

### 4.6 Localization

- ~557 keys per language, English and Russian, in one dictionary plus three domain dictionaries.
- Language is a provider-level choice, persisted; the app shell toggles it.
- Russian copy exists for the create flow, the review flow and engine credentials, not only for navigation.

State: ✅ broad; ⚠️ no automated test asserts key parity between the two languages, so a missing Russian key would fall back to English silently.

---

## 5. Real versus simulated

This distinction matters more than any other in this product, so it is stated explicitly.

| Thing | Genuinely executed | Simulated | Unproven |
| --- | --- | --- | --- |
| Timeline conversion (Samara EDL ↔ FreeCut schema) | ✅ | — | — |
| Credit hold, settlement, release, refund | ✅ | — | ❓ against a live ledger in a signed-in session |
| Job claim, lease, lifecycle, recovery | ✅ | — | ❓ against the real worker |
| Storage upload, signing, multipart, limits | ✅ | — | ❓ at multi-gigabyte scale |
| **Test worker** | — | ✅ explicitly labelled | — |
| **AI analysis and rendering** | — | — | ❓ no recorded run of the Rust engine on real footage |
| Payments | — | — | ⛔ no provider |
| Email | — | — | ⛔ no provider |

The test worker is honest: it sets `result_is_simulated`, stands in the source clip for an export, and the UI says so in both languages. No screen claims a real render happened when it did not.

---

## 6. The editor — what it actually is

This deserves precision, because it is easy to overstate.

- **Vendored from FreeCut verbatim:** 3 files, 217 lines including the licence — `defaults.ts` (FPS, track height), `audio-fade.ts`, `audio-volume.ts`. `MODIFICATIONS.md` records each one.
- **Reproduced from FreeCut's types:** the project and timeline data model.
- **Original Samara code:** the editor itself — timeline (384 lines), inspector (294), preview stage (172), media panel (126), captions (153), toolbar (172), model (387), state hook (344) — 2,140 lines.

So: the data model is FreeCut's, the editing UX is Samara's own implementation of it. Describing the product as "built on the FreeCut editor" would be inaccurate; "implements the FreeCut timeline schema" is accurate.

---

## 7. Functional gaps and defects found

| # | Finding | Impact | Effort |
| --- | --- | --- | --- |
| 1 | `npm test` does not exist although 27 test files do | The suite is invisible to convention and automation | One line |
| 2 | No payment provider connected | No revenue; every order needs manual settlement | Adapter + webhook |
| 3 | No email provider connected | No password-reset mail from the app, no notifications by mail | One adapter |
| 4 | `/jobs` is customer-reachable but operator-framed | Presentation inconsistency, no data leak | Copy or gate |
| 5 | No test asserts EN/RU key parity | A missing Russian string falls back to English silently | Small test |
| 6 | `listWorkspace` filters in memory | Will not scale past a few hundred projects per customer | Server-side filters |
| 7 | Several customer flows are only proven by unit tests | Upload-to-edit, review and delivery have never been walked end to end in a signed-in session | Manual test pass |

Items 1, 5 and 4 are cheap. Item 2 is the commercial blocker. Item 7 is the credibility blocker: the code is good, but the product has not yet been demonstrated as a whole.

---

## 8. Test coverage map

| Area | Test files |
| --- | --- |
| Money | `token-ledger`, `credits-reservation`, `commercial-lifecycle`, `cost-model`, `billing-classification`, `commerce-pricing`, `pricing-currency`, `plan-availability`, `payment-provider` |
| Machine | `engine-lifecycle`, `engine-attempts`, `engine-telemetry`, `engine-cost`, `engine-output-verification`, `engine-recovery`, `engine-credentials`, `engine-synthetic-integration`, `worker-claim`, `worker-lifecycle` |
| Review | `review-lifecycle` |
| Storage and retention | `storage`, `retention`, `retention-plan` |
| Access and UI structure | `admin-authorization`, `navigation-layout` |
| Customer flow | `create-flow` |
| Media rules | `clip-requirements` |

Distribution is correct: the irreversible operations — money and job lifecycle — are the most heavily tested. The editor, the review UI and the create flow's presentation have no unit coverage.

---

## 9. Assessment

**Strengths.** The domain logic is serious: reservations with settlement only on verified completion, immutable versioned proposals, approval-gated rendering, idempotent recovery, capability-honest settings, and an owner rule enforced on the server rather than in the navigation. Very few products at this stage get the money and the job lifecycle this right.

**Weaknesses.** Nothing takes money and nothing sends email. The product depends on one physical machine with no alerting. Several of the most important journeys are proven by unit tests and code reading but have never been walked end to end by a human in a signed-in session.

**The single most useful next step** is not a feature: it is one complete, recorded run — a real customer account, a real upload, the machine processing it, a review, an approval, a render, a download — with a note of exactly what happened at each step. That turns a well-built system into a demonstrably working product.
