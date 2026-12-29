# Samara Studio — Infrastructure Audit

**Date:** 29 December 2026 · **Scope:** the whole application as it stands in the repository and as published.
**Method:** source inspection, dependency and configuration review, secret inventory, entity and access-rule review, and execution of the build, the lint pass and the full test suite. Nothing was changed.
**Companion document:** `FUNCTIONALITY-AUDIT.md` (what the product does, feature by feature).

---

## 1. Verdict at a glance

| Area | State | Evidence |
| --- | --- | --- |
| Build | **Healthy** | `vite build` exits 0 |
| Lint | **Healthy** | `eslint . --quiet` exits 0, no errors |
| Automated tests | **Healthy, not wired to a script** | 361 tests pass, 0 fail across 27 files; there is **no `npm test` script** |
| Runtime and hosting | **Works, but outside Russia** | TanStack Start on Cloudflare Workers via Base44; published at `samara-edit-flow.base44.app` |
| Data plane | **Mature** | 24 entities, row-level access rules on every one, owner-only on all administrative tables |
| Storage plane | **Configured and working** | Own SigV4 implementation, multipart upload, signed URLs, limits and session sweeper; all four required S3 secrets set |
| Compute plane (rendering) | **Correctly local, unproven in production** | 11-action worker API v5 with token auth; 1 586-line Python worker; no cloud inference anywhere |
| Payments | **Deliberately not connected** | Orders are created `pending` / `manual` / `test_mode` with copy stating no card is charged |
| Email | **Not connected** | `sendCustomerEmail` returns `pending_provider`; notifications are in-app only |
| AI inference | **Local only** | `src/lib/ai/` is empty; no model call exists in the app |
| Observability | **Platform-only** | Base44-managed error capture; no external sink, no metrics exporter |
| Russia readiness | **Blocked at the hosting layer** | See `docs/migration/` |

---

## 2. Stack and runtime

| Item | Value |
| --- | --- |
| Framework | TanStack Start 1.168, file-based routing, server-rendered by default |
| UI | React 19, Tailwind 3.4, shadcn/ui, lucide icons |
| Build tool | Vite 8 with the Base44, Cloudflare and TanStack Start plugins |
| Runtime | Cloudflare Workers, `nodejs_compat`, `compatibility_date` 2026-09-01 |
| Server entry | `src/server.js`, built from `src/start.js` |
| Hosting | Base44, published at `https://samara-edit-flow.base44.app` |
| Source size | 5 539 lines of routes, 13 046 of components (136 files), 14 224 of library code (78 files), 5 182 of tests, 3 764 of documentation |

**Assessment.** The stack is current and conventional. The `vite.config.js` pre-bundles every runtime dependency for both browser and SSR worker, with a documented reason (a mid-session dependency makes Vite re-bundle and can load a second React on the server) — this is a considered fix, not cargo cult.

**Architectural note.** The application is a standard React + TanStack Start codebase, not a platform-locked one. The platform surface is narrow and countable: 13 files import the Base44 client, 7 import the secrets runtime, 1 imports the document helper. Every business rule is plain JavaScript. This is what makes a hosting migration feasible at all.

---

## 3. Data plane

- **24 entities**, all with explicit row-level access rules. None is open.
- **Administrative tables** (`TokenAccount`, `TokenTransaction`, `Order`, `PricingPlan`, `PromoCode`, `PromoRedemption`, `Referral`, `ProcessingAttempt`, `EngineCredential`, `Worker`, `WorkerLog`, `AuditLog`, `RetentionRun`, `StorageSettings`, `PlatformSettings`, `CustomerNotification`, `EditProposal`) are readable and writable **only** by the owner email. `EditProposal` and `CustomerNotification` are read-owner-or-creator and written server-side, which is correct: the worker produces them, the customer consumes them.
- **Customer tables** (`Project`, `MediaAsset`, `RenderJob`, `ProjectVersion`, `RevisionRequest`, `UploadSession`) are `created_by_id`-scoped with the owner as the second branch.
- **`User`** carries no custom schema — the built-in entity is untouched, which is the correct default.

**Assessment.** The access model is coherent and consistently applied, and the ownership branch is present on every customer table. The one structural limitation is inherited from the platform: ownership is expressed as a filter, not as a database constraint, so isolation depends on every query carrying the rule. The server functions do scope by the caller's own client, and the admin paths deliberately switch to the service role only after an ownership check.

**Scale note.** Several list reads are performed in JavaScript over fetched pages (`listWorkspace` loads up to 60 projects, 20 jobs, 40 proposals, then filters in memory). At the current size this is fine; it is the first thing that will not scale past a few hundred projects per customer.

---

## 4. Storage plane

| Capability | Implementation |
| --- | --- |
| Protocol | S3-compatible, own SigV4 signer (`src/lib/storage/sigv4.js`) — no AWS SDK dependency |
| Configuration | `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (all set), optional `S3_REGION` (unset → `auto`) |
| Uploads | Multipart: create → sign parts → complete, with abort and a session sweeper for abandoned uploads |
| Access | Private objects; time-limited signed URLs for playback and download |
| Limits | Per-file, per-project, per-customer, per-render; configurable in `StorageSettings`; format allowlist |
| Delivery accounting | `recordDeliveryDownload` tracks downloads and last-download time for retention |
| Verification | `HEAD` on object presence and size; SHA-256 comparison when the bucket returns a checksum |

**Assessment.** This is the strongest part of the infrastructure: provider-agnostic by construction, with a real SigV4 implementation rather than a vendor SDK, which means a bucket move is two secret values and a data copy. The honest limitation, already documented, is that a `HEAD` proves existence and size, not decodability.

`S3_REGION` being unset and defaulting to `auto` is a Tigris/R2 convention, consistent with the bucket living outside Russia.

---

## 5. Compute plane — the local worker

| Item | State |
| --- | --- |
| Worker API | `src/routes/api/public-routes/worker.js`, 1 085 lines, **11 actions**: heartbeat, poll, claim, media_url, output_session, output_part, progress, complete, cleanup, fail, log |
| Authentication | `x-worker-token` compared to `WORKER_TOKEN`; answers **503 when the secret is unset**, 401 on mismatch; optional `WORKER_ID` pinning |
| Job kinds | `ai_edit`, `final_render`, `diagnostic` |
| Claim safety | Atomic-ish claim with attempt slot arbitration; lease and recovery logic in `src/lib/engine/` |
| Worker process | `worker/samara_worker.py`, ~50 000 characters; ffprobe/ffmpeg, GPU/RAM/disk telemetry, model health, multipart output upload, Windows service installer |
| Safe default | A worker with no production pipeline claims **diagnostics only** (`DEFAULT_CLAIM_KINDS = ("diagnostic",)`) |
| Engine telemetry API | `src/routes/api/public-routes/engine.js`, 281 lines, actions `contract`, `attempt`, `status`, `ack`, `x-engine-token` / Bearer |
| Cloud inference | **None.** `src/lib/ai/` is empty; no model provider is called from the app |

**Assessment.** The security posture of the worker API is correct: no token means no service, the token never reaches the browser, and the safe default cannot silently take customer work. The design intent — customer media never leaves the owner's machine for inference — is real and verifiable in the code.

The unproven part is execution: no run of the real Rust engine, no demonstrated Windows service lifecycle, no end-to-end job on real footage has been recorded. Everything around it is implemented and tested; the engine itself is external to this repository.

---

## 6. Authentication and authorization

- Platform-owned auth: email/password with OTP verification, password reset, MFA, provider sign-in. All five auth routes exist.
- `AuthGate` / `requireSignedIn` guards the 18 authenticated routes through one pathless layout.
- **Owner authorization is server-side and single-sourced**: `src/lib/admin.js` holds the only rule (normalised, verified email), `admin-middleware.js` enforces it on server functions, `adminGuard.js` on routes, and the navigation merely hides what the server refuses.
- **9 administrative routes** exist, and all 9 are guarded by `requireOwner` on the server as well as the route.
- A non-owner holding the platform admin role gets nothing — verified by 11 explicit assertions in `admin-fns.js` and the `admin-authorization` test suite.

**Assessment.** This is well built. The rule is in one place, the server is the authority, and the UI hides rather than protects.

**Gap carried from earlier work:** the second-account isolation test (`206beats.main@gmail.com`) was never completed — the invite opened a 404 and the account did not appear as a user. Isolation is proven by tests and by code reading, not by a live second session.

---

## 7. Configuration and secrets

| Secret | Set | Used by |
| --- | --- | --- |
| `WORKER_TOKEN` | Yes | Worker API authentication |
| `WORKER_ID` | Yes | Worker identity pinning |
| `ENGINE_TOKEN` | Yes | Engine telemetry authentication |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Yes | Storage plane |
| `S3_REGION` | No (defaults to `auto`) | Optional override |
| `ENGINE_ID` | No (optional) | Pins telemetry to one engine |
| `STRIPE_SECRET_KEY`, `WIX_PAYMENTS_API_KEY`, `PAYPAL_CLIENT_SECRET` | No | Referenced by the payment provider contract; no provider connected |

All four storage secrets and both worker secrets are present, so the two paths that matter for a real job are live. The payment secrets are referenced but unused — which is consistent with no provider being connected, and worth noting because a stray read would fail.

---

## 8. Integrations

| Integration | State | Consequence |
| --- | --- | --- |
| Payments | Contract implemented (`provider.js`): normalisation, amount/currency validation, replay protection; **no provider connected** | Orders are created `pending`/`manual`/`test_mode`; the billing page states plainly that no card is charged and settlement is manual |
| Email | `sendCustomerEmail` returns `pending_provider` | In-app notifications work; nothing is emailed. No false "sent" state anywhere |
| AI / LLM | Absent by design | Analysis and planning happen on the local worker |
| Error reporting | Base44-managed capture (`error-capture.server.js`, marked do-not-edit) | Errors reach the owner through the platform; no third-party sink |
| Analytics | None installed | No consent or cookie surface needed yet |

**Assessment.** The integration layer is honest: nothing pretends to be connected. The commercial consequence is that the product cannot currently take money or send an email, which is a business gap rather than an engineering defect.

---

## 9. Build, lint and tests — measured, not assumed

| Check | Command | Result |
| --- | --- | --- |
| Production build | `npm run build` | **exit 0** |
| Lint | `npm run lint` (`eslint . --quiet`) | **exit 0**, no errors |
| Tests | `node --test "tests/*.test.js"` | **361 pass, 0 fail, 0 skipped** in ~1.8 s |

**Defect found:** `package.json` has no `test` script, so `npm test` fails with "Missing script". The suite is healthy but not runnable by the conventional command, and nothing runs it automatically. Adding `"test": "node --test \"tests/*.test.js\""` is a one-line fix and the cheapest reliability improvement available.

**Coverage shape.** 27 test files, 5 182 lines, concentrated on the money and the machine: token ledger, reservations, commercial lifecycle, cost model, billing classification, pricing and currency, plan availability, payment provider contract, engine lifecycle/attempts/telemetry/cost/output-verification/recovery, worker claim and lifecycle, retention, storage, review lifecycle, admin authorization, navigation layout, create flow. This is the right distribution — the irreversible operations are the tested ones. UI components and the editor have no unit tests; they are covered only by the navigation-layout test.

---

## 10. Observability

| Signal | Available |
| --- | --- |
| Server errors | Yes — platform capture, with secret scrubbing and size caps |
| Worker log | Yes — `WorkerLog` entity, surfaced in the processing dashboard |
| Job lifecycle | Yes — `RenderJob` stages, `ProcessingAttempt` telemetry, engine contract v2 |
| Credit visibility | Yes — ledger, reservations, holds, reconciliation panel |
| Metrics / latency / uptime | **No** — no exporter, no external monitoring |
| Alerting | **No** — nothing pages anyone |

For a product that depends on one physical machine, the absence of alerting is the most consequential observability gap: if the Windows machine goes offline, customers queue indefinitely and nobody is notified.

---

## 11. Risks, ranked

| # | Risk | Severity | Evidence |
| --- | --- | --- | --- |
| 1 | **Russian customers cannot reliably load the app.** Cloudflare traffic from Russia has been degraded since June 2025; the runtime is Cloudflare-hosted. | Critical (market) | `docs/migration/RUSSIA-INFRASTRUCTURE-REVIEW.md` |
| 2 | **No revenue path.** No payment provider is connected; orders settle manually. | Critical (business) | `commerce-fns.js`, billing page copy |
| 3 | **Single render machine.** One Windows box, no failover, no alerting. | High (operations) | Worker heartbeat logic; no alerting code |
| 4 | **No email channel.** Password reset and notifications depend on the platform's own mail. | Medium | `email-provider.js` returns `pending_provider` |
| 5 | **Data residency.** Accounts, projects and media live outside Russia. | High (legal) | Entity storage + bucket endpoint |
| 6 | **Second-account isolation unproven live.** Tests pass; no real second session was ever completed. | Medium (security assurance) | `docs/second-account-security-test.md` |
| 7 | **Claim arbitration is fail-safe, not atomic.** No unique constraint exists in the data layer; concurrent claims are arbitrated after the write. | Medium | `src/lib/engine/attempt-slot.js` |
| 8 | **Output verification is evidence-based.** `HEAD` proves presence and size, not decodability. | Medium | `output-verification.server.js` |
| 9 | **`npm test` missing.** The suite is not discoverable by convention or automation. | Low | `package.json` |
| 10 | **FreeCut is vendored thinly.** 3 upstream files (217 lines including licence); the editor UI is original code following FreeCut's schema. Any claim of "the FreeCut editor" would be inaccurate. | Low (accuracy) | `src/freecut/`, `MODIFICATIONS.md` |

---

## 12. Recommended next actions

Ordered by leverage, none of them started in this audit.

1. **Add the `test` script** and run the suite on every change — one line, immediately useful.
2. **Connect one payment provider** behind the existing contract (YooKassa for the Russian market), so the ledger has a real settlement path.
3. **Add a worker-offline alert** — an email or push when no heartbeat arrives for 10 minutes. This protects the single most fragile component.
4. **Decide the hosting question** in `docs/migration/`; everything else in the Russia plan depends on it.
5. **Complete the second-account isolation test** with a working invite, so the security claim rests on a live session, not only on tests.
6. **Connect Unisender Go** behind `sendCustomerEmail` when the hosting decision is made, so transactional email stays in-country.

---

## 13. What this audit did not do

- It did not change code, schema, secrets, hosting or provider accounts.
- It did not run the real Windows worker, the Rust engine, or a job on real footage.
- It did not test any payment or email provider, because none is connected.
- It did not verify Base44's own sub-processors, backups or export capabilities.
- It did not perform a live second-account authorization test.
