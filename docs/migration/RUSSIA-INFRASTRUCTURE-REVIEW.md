# Samara Studio — Russia-First Infrastructure Review

**Status:** read-only audit. No production code, schema, secret or infrastructure was changed.
**Audit date:** 29 December 2026.
**Companion documents:** `RUSSIA-PROVIDER-COMPARISON.md`, `RUSSIA-DATA-LOCALIZATION.md`.

---

## 1. Executive summary

Samara Studio is architecturally closer to a Russia-first product than most AI video tools, because the expensive and sensitive part — AI analysis and rendering — already runs on the owner's Windows machine inside Russia, with outbound HTTPS only. There is no cloud inference in the customer path.

The problem is everything around that machine.

| Layer | Current | Russia-ready? | Why |
| --- | --- | --- | --- |
| Render and AI analysis | Owner's Windows machine, local | **Yes** | Already local; no external inference |
| Media storage | Tigris / S3-compatible, outside Russia | **No** | Data residency, and payment/contracting friction |
| Application database | Base44 managed store, outside Russia | **No** | Primary collection of personal data happens abroad |
| Authentication | Base44 auth, outside Russia | **No** | Account records are personal data |
| Application runtime and delivery | Cloudflare Workers | **No** | Traffic from Russia has been degraded since June 2025 |
| Transactional email | No provider connected | **Partly** | Nothing to migrate, but nothing to send with either |
| Payments | No provider connected | **Partly** | Nothing to migrate; must be a Russian PSP when connected |
| Error reporting | Base44 managed capture | **No** | Stack traces contain personal data and leave the country |
| Billing ledger and credits | Base44 entities, server-side logic | **Logic yes, storage no** | The logic is provider-agnostic; the records are not local |

**Headline finding:** the product cannot be made Russia-first by swapping storage and payments. The runtime, the database and the auth store all sit on a foreign platform, and the runtime is on the one provider whose Russian traffic is actively impaired. This is a hosting decision, not a code cleanup.

**Second finding, and the good news:** the application is a standard TanStack Start + React codebase. The platform-specific surface is small and countable (section 4). A port is a bounded engineering project, not a rewrite.

---

## 2. What "operational without foreign services" actually requires

The requirement is a failure test, not a feature list. Take each foreign dependency away and ask whether a Russian customer can still upload, get a video and pay for it.

| Dependency removed | What breaks today | What must exist instead |
| --- | --- | --- |
| Cloudflare | The app does not load in Russia at all | Runtime in a Russian cloud behind a Russian CDN |
| Base44 database | Every list, project and ledger read fails | Managed PostgreSQL in a Russian region |
| Base44 auth | Nobody can sign in | Self-hosted identity service in Russia |
| Tigris | Uploads and playback fail | S3 bucket in Russia (same protocol) |
| Resend | Nothing — no provider connected | Unisender Go |
| PostHog / Sentry | Nothing — not connected | Self-hosted error sink, or none |
| Stripe / Wix Payments | Nothing — no provider connected | YooKassa / CloudPayments |

Four of the seven are already absent or empty. That is why the migration is smaller than it looks: the only hard dependencies are hosting, database, auth and storage.

---

## 3. Target reference architecture

```
                       Russian customer
                              │ HTTPS
                              ▼
        ┌────────────────────────────────────────────┐
        │  Russian CDN  (Selectel / Yandex / VK)     │
        │  TLS terminated in Russia, static assets   │
        └───────────────────┬────────────────────────┘
                            │
        ┌───────────────────▼────────────────────────┐
        │  Application runtime — Russian cloud       │
        │  TanStack Start server functions           │
        │  • customer API        • worker API v5     │
        │  • payment webhooks    • engine ingest     │
        └───┬───────────┬───────────────┬────────────┘
            │           │               │
            │           │               └──────────────► Unisender Go (email, RU)
            │           │
            │           └──────────────► YooKassa / CloudPayments (payments, RU)
            │                                    ▲
            │                                    │ signed webhook
            ▼                                    │
  ┌─────────────────────────┐        ┌───────────┴────────────┐
  │ Managed PostgreSQL (RU) │        │ Object storage S3 (RU) │
  │ accounts, projects,     │        │ source media, renders  │
  │ ledger, audit, jobs     │        │ versioning on          │
  └───────────┬─────────────┘        └───────────┬────────────┘
              │                                  │
              ▼                                  ▼
     Backups (RU, second zone)          Backups / lifecycle rules (RU)

        ┌────────────────────────────────────────────┐
        │  Owner's Windows machine (Russia, local)   │
        │  claims job → downloads media → Whisper    │
        │  → planning → FFmpeg render → uploads      │
        │  outbound HTTPS only, no inbound ports     │
        └────────────────────────────────────────────┘
```

Properties this design guarantees:

1. **No foreign service on the critical path.** Every arrow terminates in Russia.
2. **The worker contract does not change.** Worker API v5, bearer authentication, claim/lease logic and lifecycle stay exactly as they are. The machine only needs a new base URL.
3. **Storage stays S3.** The application already speaks S3 with a configurable endpoint, so the bucket move is a copy plus two secret values.
4. **Rendering cost does not move.** The GPU work is already local and stays local; the cloud bill is a web app, a database and a bucket.

---

## 4. Coupling surface — how big is the port, really

Measured from the current codebase, not estimated:

| Coupling | Count | Nature |
| --- | --- | --- |
| Files importing the Base44 browser client (`@/api/base44Client`) | **13** | Entity CRUD and auth calls — all go through one client module |
| Files importing `base44:runtime` (secrets) | **7** | Server-only secret access |
| Files importing `base44:document` | **1** | Root document script injection |
| Server-function modules | **8** | Plain `createServerFn` handlers — framework code, not platform code |
| Route files | **28** | Standard TanStack routes |
| Public API routes | **3** | `worker`, `engine`, `worker-audit` — already ordinary HTTP handlers |

**Reading:** the platform is reached through **one client module** plus a secret accessor. Every business rule — ledger, reservations, settlement, cost model, review lifecycle, recovery, retention, output verification — is written in plain JavaScript against an entity-shaped API. That is the definition of a replaceable adapter boundary, and it was the right design decision.

A port therefore means implementing a Base44-compatible client against PostgreSQL + a self-hosted identity service, then changing imports. It does not mean rewriting the ledger or the review lifecycle.

**Already-correct seams worth protecting:**

| Seam | File | Why it matters |
| --- | --- | --- |
| Storage plane | `src/lib/storage/s3.server.js`, `src/lib/storage/service.server.js` | Pure S3 with endpoint/bucket/region overrides and SigV4 signing — provider-agnostic by construction |
| Payment contract | `src/lib/payments/provider.js` | Provider-neutral event normalisation, amount validation, idempotency keys |
| Email hand-off | `src/lib/notifications/email-provider.js` | Single function, explicitly reports "no provider connected" |
| Worker contract | `src/routes/api/public-routes/worker.js` | Bearer token, atomic claim, lease, lifecycle — independent of hosting |
| Error capture | `src/lib/error-capture.server.js` | Isolated in one managed file, so replacing it is local |

None of these need redesign. They need a different implementation behind the same interface.

---

## 5. Failure-mode matrix

What a Russian customer experiences when a foreign dependency fails, before and after migration.

| Failure | Today | After migration |
| --- | --- | --- |
| Cloudflare throttles Russian traffic | Page stalls after the first few kilobytes; upload never starts | No effect — traffic never touches Cloudflare |
| Base44 platform incident | Full outage | No effect |
| Tigris regional issue | Media unavailable | No effect |
| Russian CDN incident | — | Degraded delivery; runtime still reachable directly |
| Russian cloud region outage | — | Restore from the second Russian region; database PITR |
| Payment provider outage | — | Checkout unavailable; existing credits still usable, so customers are not fully blocked |
| Email provider outage | — | In-app notifications still work; email is secondary by design |
| Owner's Windows machine offline | Jobs queue indefinitely — **this is today's real single point of failure** | Unchanged. Mitigation is operational: a second machine, or a documented SLA |

That last row deserves emphasis: the render capacity is one physical machine. No hosting migration changes that. It is a business-continuity risk independent of the Russia question, and it should be addressed with a spare machine or a documented recovery time.

---

## 6. Migration plan

Phased, with exit criteria. No phase begins until the previous one's criteria are met, and no phase changes customer balances, orders or settled ledger entries.

### Phase 0 — decisions and paperwork (no code)

- Choose the primary cloud (recommendation: Yandex Cloud) and the secondary (VK Cloud).
- Register the operator with Roskomnadzor; commission the privacy policy and consent text.
- Apply for merchant accounts at two payment providers in parallel.
- Obtain a formal quote from the chosen cloud for the section 3 architecture.

**Exit criteria:** signed cloud contract, PSP application submitted, operator notification filed, legal review of section 9 questions scheduled.

### Phase 1 — media and outbound channels (low risk, high value)

- Create the Russian S3 bucket; copy existing objects with checksum verification.
- Repoint `S3_ENDPOINT` / `S3_BUCKET` / keys; verify signed upload and download end to end.
- Implement the Unisender Go adapter behind `sendCustomerEmail`.
- Implement one payment adapter (recommendation: YooKassa) behind the existing provider contract, with a webhook route and server-side verification by API re-fetch.
- Point the Windows worker at the new base URL when the runtime moves.

**Exit criteria:** a test project uploads, renders, uploads output and delivers from the Russian bucket; a test payment settles, refunds and is visible in the ledger; a transactional email arrives at a Russian mailbox.

### Phase 2 — data plane (the hard part)

- Provision managed PostgreSQL in Russia.
- Implement the Base44-compatible data client (entities, filters, aggregates, pagination) over SQL, preserving the current access rules.
- Migrate auth: self-hosted identity with email/password, OAuth where required, MFA, sessions.
- Dump, restore and reconcile; run a dual-write or a short write freeze, then cut reads over.
- Move backups and retention into Russia.

**Exit criteria:** every entity readable and writable through the new client; access rules proven with two real accounts; ledger totals byte-identical before and after; rollback rehearsed once.

### Phase 3 — runtime and delivery cutover

- Deploy the TanStack Start app to the Russian cloud behind the Russian CDN.
- Repoint DNS; keep the old deployment reachable read-only for a defined window.
- Confirm Russian and non-Russian access from real networks.
- Disable foreign error reporting for Russian traffic.

**Exit criteria:** 7 consecutive days with no foreign service required for a complete customer journey; error rate and p95 latency at or better than baseline.

### Phase 4 — decommission

- Export remaining data, revoke secrets, delete foreign buckets, close foreign accounts.
- Update the cross-border transfer register to show only intentionally retained flows.

**Exit criteria:** the register lists no accidental transfers; the old stack is deleted, not merely switched off.

---

## 7. Cost delta (planning)

| Item | Today | Target (Russia) |
| --- | --- | --- |
| Runtime + database + storage + egress | Bundled in the current platform plan | **≈ 11 000 – 16 000 ₽/month** (see comparison document) |
| Render compute | Owner's machine | Unchanged — no cloud GPU |
| Email | None connected | Per-message, low volume |
| Payment fees | None | From 2.8 % of processed volume |
| Engineering | — | The dominant cost: Phase 2 is the largest single work item |

The cloud bill is not the obstacle. The engineering time in Phase 2 is.

---

## 8. Risks and open questions

| Risk | Severity | Mitigation |
| --- | --- | --- |
| Cloudflare degradation worsens before migration | **High** | Move Phase 3 earlier if Russian traffic already converts poorly; a reverse proxy in Russia in front of the current runtime is a stopgap, not a fix |
| Auth migration breaks sign-in for existing customers | High | Dual-run, forced password reset only if unavoidable, rehearsed rollback |
| Data client diverges subtly from platform semantics (pagination, aggregates, access rules) | High | Port against the existing test suite; keep the entity-shaped interface so handlers do not change |
| Single Windows machine remains the render bottleneck | Medium | Spare machine or documented recovery time |
| Payment KYC rejected | Medium | Two applications in parallel |
| Legal position on video as biometric data unresolved | Medium | Counsel question 2; until resolved, treat media as sensitive and keep it in-country |
| Cost model assumptions wrong by a wide margin | Low | Re-quote before signing; the ranking is stable |

**Unresolved technical questions this audit could not answer:**

1. Whether Base44's own platform terms permit a data export of the shape Phase 2 needs.
2. Whether a self-hosted identity service satisfies the regulator's reading of "primary collection" (counsel question 4).
3. The exact behaviour of the Russian CDN under sustained large-file upload traffic — needs a load test.
4. Whether the current entity access rules can be expressed one-to-one in PostgreSQL row-level security, or whether some need application-level enforcement.

---

## 9. Recommendation

1. **Treat hosting as the first-order problem, not storage.** Moving the bucket and the payment provider improves compliance but does not make the product usable in Russia while the runtime is Cloudflare-hosted.
2. **Keep the adapter boundaries exactly as they are.** Storage, payments, email and the worker contract are already provider-neutral. Every new integration should implement an existing interface rather than adding a parallel path.
3. **Move in the order: media and outbound channels, then data plane, then runtime.** Each phase is independently valuable and independently reversible.
4. **Do not connect a foreign service in the meantime.** Adding Resend, PostHog or Sentry now would create exactly the dependency this audit is trying to remove.
5. **Protect the one thing that is already right:** the local Windows worker. It is the product's structural advantage in this market and should not be replaced by a foreign cloud renderer.

---

## 10. What this audit did not do

- It did not change production code, schema, secrets, hosting or any provider account.
- It did not create a cloud account, sign a contract or obtain a formal quote.
- It did not test any provider's real performance, onboarding or support.
- It did not obtain a legal opinion; the localization questions are explicitly referred to counsel.
- It did not verify Base44's own sub-processors or export capabilities.

The three documents together define the target and the path. Execution is a separate, scoped project.
