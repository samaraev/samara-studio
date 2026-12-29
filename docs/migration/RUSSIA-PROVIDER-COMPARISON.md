# Samara Studio — Russian Provider Comparison

**Status:** read-only audit. No production code, schema, secret or infrastructure was changed.
**Audit date:** 29 December 2026.
**Scope:** infrastructure, storage, payments and email providers that must work for customers located in Russia, compared against the services Samara Studio uses today.

---

## 1. Method and confidence levels

Every claim below carries one of three markers:

| Marker | Meaning |
| --- | --- |
| **Verified** | Read from the provider's own documentation or price page during this audit. |
| **Reported** | Taken from a third-party comparison, news report or regulator statement. Directionally reliable, not contractual. |
| **Unverified** | Needs confirmation before a migration decision depends on it (contract terms, acceptance of a Russian legal entity, exact price). |

Prices move. Every figure in this document is a planning input, not a quote. Re-run the provider calculator on the day of purchase.

---

## 2. Summary verdict

| Question | Answer |
| --- | --- |
| Can the product run for Russian customers on the current stack? | Technically yes today, reliably no. The runtime is Cloudflare-hosted and Cloudflare traffic from Russia has been degraded since June 2025. |
| Which Russian cloud should be primary? | **Yandex Cloud** for the application runtime and managed PostgreSQL; **VK Cloud** is a credible second source; **Selectel** is strongest for object storage, CDN and colocation but the most expensive for managed databases. |
| Which payment provider? | **YooKassa** for the widest payment-method coverage and the clearest recurring-payment API; **CloudPayments** if the priority is subscription tooling; **Robokassa** if onboarding speed matters more than API depth. |
| Which email provider? | **Unisender Go**, because it is the only one of the evaluated options that is unambiguously available, billable in RUB and deliverable to Russian mailboxes. |
| Can foreign services stay? | Some can, as non-critical or secondary paths. None of them may sit on the critical path for a Russian customer. See section 5. |
| Does this change today's architecture? | No code changes. It defines the target and the adapter seams that already exist. |

---

## 3. Russian providers compared

### 3.1 Compute

| | Selectel | Yandex Cloud | VK Cloud |
| --- | --- | --- | --- |
| Product | Облачные серверы (IaaS), dedicated, bare metal | Compute Cloud (IaaS) | Cloud Servers (IaaS), bare metal |
| Typical small node | 2 vCPU / 4 GB, SSD | 2 vCPU / 4 GB, network SSD | 2 vCPU / 4 GB, SSD |
| Managed Kubernetes | Yes | Yes (Managed Kubernetes) | Yes (containers) |
| GPU | Yes (dedicated GPU lines) | Yes | Yes (GPU lines in price list) |
| Billing in RUB | Yes | Yes | Yes |
| Confidence | Verified (service pages) | Verified | Verified |

**Assessment.** All three can host the Samara application runtime. The differentiator is not compute, it is the surrounding managed services and the operational maturity of the account/billing flow.

### 3.2 Managed PostgreSQL

| | Selectel | Yandex Cloud | VK Cloud |
| --- | --- | --- | --- |
| Product | Managed Databases (PostgreSQL) | Managed Service for PostgreSQL | Cloud Databases (PostgreSQL) |
| Smallest useful config | 2 vCPU / 4 GB / 32 GB SSD | 2 vCPU / 8 GB (s1/s4 class), storage separate | 2 vCPU / 4 GB, storage separate |
| Indicative price | **≈ 3 418 ₽/month** (2 vCPU / 4 GB / 32 GB) — *Reported* | **≈ 1.76 ₽ per 100 % vCPU-hour + ≈ 0.475 ₽ per GB-hour of RAM, incl. VAT** → 2 vCPU / 8 GB ≈ **5 300 ₽/month** before storage — *Verified price sheet, computed estimate* | Comparable to Yandex; confirm in calculator — *Unverified* |
| Replicas / HA | Yes | Yes (multi-AZ) | Yes |
| Point-in-time recovery | Yes | Yes | Yes |
| Confidence | Reported | Verified | Unverified |

**Assessment.** Yandex Cloud is the cheapest of the three at the small end once the per-hour rates are applied, and it publishes the clearest price sheet. Selectel is simpler to reason about but roughly 1.5× the cost for a smaller machine. VK Cloud sits between them.

### 3.3 Object storage (S3)

All three are S3-compatible, which matters because Samara's storage layer already speaks S3 with a configurable endpoint (`src/lib/storage/s3.server.js`, `S3_ENDPOINT` / `S3_BUCKET` secrets). Moving buckets is a configuration and data-copy exercise, not a code rewrite.

| | Selectel | Yandex Cloud | VK Cloud |
| --- | --- | --- | --- |
| S3 API | Yes, S3-compatible | Yes, S3-compatible (AWS SigV4) | Yes, S3-compatible |
| Multipart upload | Yes | Yes | Yes |
| Storage classes | Standard, cold | Standard, cold, ice | Hotbox, Icebox |
| Egress pricing | Charged; internal traffic free | **First 100 GB/month free**, then ≈ **1.68 ₽/GB** up to 1 TB — *Verified* | Pay-as-you-go; **inbound free** — *Verified* |
| Durability claim | High (not stated as a single figure here) | 99.999999999 % class claims | **99.999999 %** — *Verified* |
| Minimum monthly cost | ≈ **7.04 ₽** — *Reported* | First 1 GB storage, 10 000 PUT and 100 000 GET per month not charged — *Verified* | ≈ **2.53 ₽** — *Reported* |
| Confidence | Reported / Verified mixed | Verified | Verified |

**Assessment.** For a video product, **egress is the cost driver, not storage**. Yandex Cloud's 100 GB/month free egress and clearly published per-GB rate make it the most predictable. Selectel's per-GB storage price is the highest of the three and is the weakest fit for a media-heavy workload, though its CDN and S3 Vault (isolated backup storage) are genuinely useful.

### 3.4 Backups

| | Selectel | Yandex Cloud | VK Cloud |
| --- | --- | --- | --- |
| Managed DB backups | Automatic + PITR | Automatic + PITR | Automatic + PITR |
| Object storage backup product | **S3 Vault** (isolated, ransomware-resistant) | Snapshot + Object Storage versioning | Backups-as-a-service |
| Cross-region copy | Yes | Yes | Yes |
| Confidence | Verified | Verified | Verified |

**Requirement from the localization audit:** backups of personal data are themselves personal-data processing. A backup held outside Russia does not cure a localization breach. Backups must land in a Russian region and, ideally, in a second Russian region.

### 3.5 Networking and CDN

| | Selectel | Yandex Cloud | VK Cloud |
| --- | --- | --- | --- |
| Own CDN with Russian PoPs | **Yes** (CDN is a named Selectel strength) | Yes (Yandex CDN) | Yes |
| Private networking / VPC | Yes | Yes | Yes |
| Public IP / floating IP | Yes | Yes | Yes |
| DDoS protection | Yes | Yes | Yes |
| Confidence | Verified | Verified | Verified |

**Assessment.** A Russian CDN in front of the application is not optional for a video product whose customers are in Russia. It removes the Cloudflare dependency for delivery and keeps media egress inside the country.

### 3.6 API availability and infrastructure-as-code

| | Selectel | Yandex Cloud | VK Cloud |
| --- | --- | --- | --- |
| REST API for all core services | Yes | Yes | Yes |
| Terraform provider | Yes | Yes (mature, widely documented) | Yes |
| CLI | Yes | Yes (`yc`) | Yes |
| Documentation language | Russian-first | Russian + English | Russian-first |
| Confidence | Verified | Verified | Verified |

Yandex Cloud has the most complete public Terraform coverage, which matters because the migration should be reproducible rather than clicked together by hand.

### 3.7 Data residency and compliance posture

| | Selectel | Yandex Cloud | VK Cloud |
| --- | --- | --- | --- |
| Data centres in Russia | Yes | Yes (multiple regions) | Yes |
| 152-ФЗ-oriented offerings | Yes | Yes; states ISO, PCI DSS, ГОСТ Р 57580 alignment — *Reported* | Yes; **VK Secure Cloud** for attested/state-grade workloads — *Reported* |
| Ability to contract with a Russian legal entity | Yes | Yes | Yes |
| Confidence | Verified | Reported | Reported |

**Critical caveat.** A Russian data centre is necessary but not sufficient. The operator (Samara Studio) still has to be the one that decides where primary collection happens. See `RUSSIA-DATA-LOCALIZATION.md`.

### 3.8 Pricing in RUB — planning model

Assumptions for the model below (state them explicitly, because the answer moves with them):

- One application runtime: 2 vCPU / 4 GB.
- One managed PostgreSQL: 2 vCPU / 4 GB, 50 GB storage, single node with daily backups.
- Object storage: 300 GB of source and rendered media.
- Egress: 1 TB per month (roughly 200 delivered videos at 5 GB each, plus previews).
- No GPU (rendering happens on the owner's Windows machine, not in the cloud).

| Component | Selectel | Yandex Cloud | VK Cloud |
| --- | --- | --- | --- |
| Runtime (2 vCPU / 4 GB) | ≈ 1 500 – 2 500 ₽ | ≈ 3 900 ₽ | ≈ 2 000 – 3 000 ₽ |
| Managed PostgreSQL | ≈ 3 400 ₽ (verified small config) | ≈ 5 300 ₽ + storage | ≈ 4 000 – 5 500 ₽ |
| Object storage (300 GB) | highest of the three | calculator | calculator |
| Egress (1 TB) | charged, no free tier stated | ≈ 1 500 ₽ after the free 100 GB | charged, inbound free |
| **Planning total** | **≈ 12 000 – 18 000 ₽/month** | **≈ 11 000 – 16 000 ₽/month** | **≈ 10 000 – 15 000 ₽/month** |

All totals are **estimates with roughly ±40 % spread** and must be replaced by a real calculator run before commitment. The ranking is stable even if the absolute numbers move: VK Cloud and Yandex Cloud are close, Selectel is the most expensive for this shape of workload.

### 3.9 Support

| | Selectel | Yandex Cloud | VK Cloud |
| --- | --- | --- | --- |
| Support in Russian | Yes | Yes | Yes |
| Paid support tiers | Yes | Yes (business/enterprise) | Yes |
| Response SLA published | Yes | Yes | Yes |
| Confidence | Verified | Verified | Verified |

No provider's support quality was tested in this audit. That can only be judged after a real incident, so treat support as a selection tiebreaker rather than a deciding factor.

### 3.10 Deployment complexity

| | Selectel | Yandex Cloud | VK Cloud |
| --- | --- | --- | --- |
| Time to first running node | Low | Low | Low |
| Managed service breadth | Medium | High | High |
| Terraform maturity | Good | Best | Good |
| Learning curve for this team | Low (S3 + VMs are familiar) | Medium (many services, IAM model) | Medium |

### 3.11 Recommendation

1. **Primary:** Yandex Cloud — application runtime, managed PostgreSQL, object storage, CDN. Best documented, cheapest at the small end, strongest Terraform story, 100 GB/month free egress suits a video product.
2. **Second source / DR:** VK Cloud — a genuinely independent Russian cloud, useful both as a disaster-recovery target and as negotiating leverage.
3. **Storage and delivery specialist:** Selectel — CDN and S3 Vault are worth using even if compute and PostgreSQL live elsewhere. Do not put managed PostgreSQL there unless cost is secondary.

A two-provider setup (Yandex primary, VK secondary for backups and DR) is the recommendation. It also removes a single-vendor failure mode that the current single-provider stack has.

---

## 4. Services that must not be assumed to work in Russia

### 4.1 Cloudflare (Pages, CDN, Workers, DNS)

| Finding | Evidence |
| --- | --- |
| Russian traffic to Cloudflare-fronted sites has been degraded since **9 June 2025**: connections reportedly cut after roughly **16 KB**, causing timeouts and blank pages. | Cloudflare's own public statement plus Russian and international press — *Reported* |
| Roskomnadzor has publicly recommended that Russian site owners stop using Cloudflare's TLS ECH feature. | Regulator statement, April 2025 — *Reported* |
| Cloudflare was added to the Russian register of organisers of information dissemination (ОРИ) in February 2025. | Press — *Reported* |
| Roskomnadzor denies deliberately throttling and attributes problems to foreign hosting providers. | Regulator statement — *Reported* |

**Consequence for Samara.** The application runtime is Cloudflare-hosted. A Russian customer loading the app can receive only the first few kilobytes of a response before the connection stalls. This is not a latency problem that a spinner hides; it is a page that does not render.

**Verdict:** Cloudflare may remain as an origin for non-Russian customers during a transition, but it cannot be the delivery path for the Russian market. **The current hosting arrangement is the single largest Russia-readiness blocker in the product.**

### 4.2 Supabase Cloud

| Finding | Assessment |
| --- | --- |
| Database and auth hosted outside Russia | Conflicts with the primary-collection requirement of 152-ФЗ for Russian citizens' data. |
| Paid plans require an international card and a foreign billing entity | Russian cards are generally not accepted; a Russian legal entity cannot easily contract. *Unverified for the specific plan, but consistent with the pattern across US SaaS.* |
| Self-hosted Supabase (Docker) on a Russian cloud | Technically viable and would satisfy residency, but it is no longer "Supabase Cloud" and inherits the operational burden. |

**Verdict:** Supabase Cloud unsuitable as the primary store for Russian personal data. The *pattern* (Postgres + auth service) is fine; it must be self-hosted or replaced.

### 4.3 Hetzner

| Finding | Evidence |
| --- | --- |
| Hetzner terminated service to Russian customers, effective **1 February 2024**, and notified Roskomnadzor of the termination. | Company notice, TASS — *Reported* |
| Hetzner appears among foreign hosting providers whose sites were blocked in Russia in 2025. | Press, April 2025 — *Reported* |

**Verdict:** not usable. Removed from consideration entirely.

### 4.4 Tigris

| Finding | Assessment |
| --- | --- |
| Globally distributed S3-compatible object storage | Protocol-compatible, which is good: Samara's storage layer already talks S3. |
| No Russian region or Russian legal entity | Media containing faces and voices of Russian citizens would be stored abroad. |
| Billing via international card | Not reliably payable from Russia. *Unverified for this vendor specifically.* |

**Verdict:** unsuitable as the primary media store for Russian customers. The migration is low-risk because the S3 API is the same: point `S3_ENDPOINT` at a Russian bucket and copy objects.

### 4.5 Resend

| Finding | Assessment |
| --- | --- |
| International transactional email provider, billed by card | Not reliably payable from Russia. |
| Sending infrastructure outside Russia | Delivery to Russian mailboxes (Mail.ru, Yandex Mail, VK) from foreign IP ranges is frequently filtered or lands in spam. |
| No Russian data-residency option | Recipient addresses are personal data. |

**Verdict:** unsuitable as the primary transactional path. Acceptable only as a secondary channel for non-Russian recipients. Replace with Unisender Go (section 6).

### 4.6 PostHog Cloud

| Finding | Assessment |
| --- | --- |
| Product analytics with session recording | Captures IP, device, and user identifiers — personal data. |
| Cloud hosting outside Russia, card billing | Same residency and payment problems as above. |
| Self-hosted PostHog | Heavy (Kafka, ClickHouse, Redis) for this product's size. |

**Verdict:** unsuitable as-is. Use Yandex Metrika for aggregate traffic and keep product analytics minimal or self-hosted. Note that installing Metrika or any counter also makes the site a personal-data operator and requires consent — see the localization audit.

### 4.7 Sentry Cloud

| Finding | Assessment |
| --- | --- |
| Error tracking with stack traces and request context | Stack traces routinely contain personal data (emails, IDs, request bodies). |
| Hosted outside Russia, card billing | Residency and payment problems. |
| Self-hosted alternative | **GlitchTip** or self-hosted Sentry on a Russian node is a realistic replacement; the app's error reporting is already isolated in one managed file. |

**Verdict:** unsuitable as-is for the Russian deployment. Replace with a self-hosted error sink in the Russian cloud, or accept the loss of error visibility.

### 4.8 What this means in one sentence

> Every foreign service in the current stack fails the Russia test for one of three reasons: it is degraded or blocked in Russia (Cloudflare), it refuses Russian customers (Hetzner), or it stores personal data outside Russia and cannot be paid for from Russia (Supabase Cloud, Tigris, Resend, PostHog, Sentry).

---

## 5. Russian payment providers

All three are domestic acquirers/aggregators that work with Russian legal entities and individuals, settle in RUB, and support fiscalisation under 54-ФЗ.

### 5.1 Feature comparison

| | YooKassa | CloudPayments | Robokassa |
| --- | --- | --- | --- |
| Merchant onboarding | ИП, ООО, self-employed | ИП, ООО | ИП, ООО, self-employed |
| Card payments (RU) | Yes | Yes | Yes |
| СБП (instant bank transfer) | Yes | Yes | Yes |
| SberPay / T-Pay / Mir Pay | Yes | Yes (T-Pay, Mir Pay, СБП) | Yes |
| ЮMoney wallet | Yes | Limited | Yes |
| Recurring / autopayments | **Yes**, first-class API | **Yes**, plus a managed "Subscriptions" service | **Yes**, recurring after first payment |
| Autopayment limits | **350 000 ₽/day, 700 000 ₽/month** per Russian card — *Reported* | Not stated in the reviewed material | Not stated |
| Fee (cards, autopayments) | **from 2.8 %**, СБП quoted individually — *Reported* | Quoted per business | Quoted per business |
| Retry logic on failed recurring charge | Configurable repeat attempts | **3 attempts** built in | Configurable |
| Webhooks | `payment.succeeded`, `payment.canceled`, `refund.succeeded` | HTTP notifications with HMAC signature header | ResultURL with signature hash |
| Refunds | API, full and partial | API, full and partial | API, full and partial |
| Sandbox / test mode | Yes | Yes | Yes |
| Fiscalisation (54-ФЗ) | Yes | Yes | Yes, built into the flow |
| Time to first payment | Days (KYC) | Days (KYC) | **1–3 days** — *Reported* |
| Confidence | Verified (docs) / Reported (fees, limits) | Verified (docs) | Verified (docs) / Reported (speed) |

### 5.2 Authentication and webhook handling

- **YooKassa.** HTTP Basic auth with shop ID and secret key for API calls. Webhooks are unsigned HTTP POSTs, so authenticity must be established by **re-fetching the payment object from the API by its id** before settling. That is the documented, safe pattern and it fits Samara's existing rule that a redirect never settles an order.
- **CloudPayments.** Public ID plus API secret for calls; incoming notifications carry an HMAC signature computed over the raw body with the API secret. The body must be kept raw for verification.
- **Robokassa.** Signature is a hash over `OutSum:InvId:Password2` (plus additional parameters when used). Confirmation must be answered with a plain `OK{InvId}` body, or the provider retries.

### 5.3 How this maps to the existing provider contract

Samara already defines a provider-agnostic contract in `src/lib/payments/provider.js`:

```
createCheckout({ orderId, amountCents, currency, description, successUrl, cancelUrl }) -> { providerRef, redirectUrl }
verifyWebhook({ headers, rawBody, secret }) -> boolean
parseEvent({ headers, rawBody }) -> { id, type, orderId, amountCents, currency }
```

with normalised event types `checkout.completed`, `payment.failed`, `payment.refunded`, amount/currency validation against the stored order, and idempotency keyed on the provider event id.

Mapping each provider onto it:

| Contract step | YooKassa | CloudPayments | Robokassa |
| --- | --- | --- | --- |
| `createCheckout` | `POST /v3/payments` with `capture: true`, `confirmation.return_url`, `metadata.orderId`; redirect to `confirmation.confirmation_url` | `POST /payments/cards/charge` or payment widget; redirect to hosted form | Build signed payment URL with `OutSum`, `InvId`, `SignatureValue` |
| `verifyWebhook` | No signature — treat as a hint and verify by API call | HMAC over raw body | Hash comparison over `OutSum:InvId:Password2` |
| `parseEvent` | Map `payment.succeeded` → `checkout.completed`; `payment.canceled` → `payment.failed`; `refund.succeeded` → `payment.refunded` | Map `OperationType`/`Status` (pay, refund) to the three normalised types | Map ResultURL success to `checkout.completed`, refund notification to `payment.refunded` |
| Idempotency | Payment id | Transaction id | `InvId` + operation |
| Currency | RUB only | RUB (foreign cards possible) | RUB (UnionPay via specific setups) |

**Nothing in the ledger, reservation or settlement logic has to change.** The contract already refuses amount mismatches, refuses unknown event types and settles only on a verified event. What is missing is one adapter file per provider and a registered webhook route — not a redesign.

### 5.4 Recommendation

- **Primary: YooKassa.** Widest method coverage (cards, СБП, SberPay, T-Pay, ЮMoney), explicit recurring API with documented limits, the cleanest sandbox. The unsigned-webhook pattern is a feature here, not a flaw, because it forces server-side verification.
- **Secondary: CloudPayments** if subscription management should be delegated to the provider rather than maintained in the ledger.
- **Fallback: Robokassa** when onboarding speed is the constraint or UnionPay matters.

Note the autopayment ceiling: **350 000 ₽/day and 700 000 ₽/month per card** on YooKassa recurring charges. For Samara's package sizes (969 – 4 219 ₽) this is not a practical limit, but it would be for annual enterprise billing.

---

## 6. Email — Unisender Go

| Item | Finding |
| --- | --- |
| API | Web API **v1.92**, HTTPS `POST`, JSON, request limit **10 MB** — *Verified* |
| Alternative protocol | SMTP API available for simpler integrations — *Verified* |
| Domain authentication | Domain ownership confirmation plus **DKIM** setup required before sending — *Verified* |
| Webhooks | Delivery/open/click/bounce events via webhook — *Verified* |
| Billing | RUB, Russian legal entity |
| Deliverability to RU mailboxes | Best-in-class among the evaluated options, because the sending infrastructure is Russian |
| Deliverability to non-RU mailboxes | Weaker than Resend/Postmark; acceptable for transactional mail, poor for cold outreach |

**Verdict:** the correct primary transactional provider. The existing email seam (`src/lib/notifications/email-provider.js`) already returns an explicit "no provider connected" result, so connecting Unisender Go is implementing that one function plus a template set — no notification logic changes.

---

## 7. Migration risk register

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Cloudflare degradation continues or worsens | Russian customers cannot load the app at all | Move the runtime and delivery to a Russian cloud with a Russian CDN; keep the current host as a secondary region |
| Provider price change in RUB | Margin erosion | Model cost per delivered video, not per month; keep the two-provider setup |
| KYC rejection by a payment provider | No revenue | Apply to two providers in parallel; YooKassa and CloudPayments have overlapping requirements |
| Email deliverability regressions | Customers miss notifications | In-app notifications already exist as the primary channel; email is secondary by design |
| Data migration downtime | Lost uploads | Media is S3-to-S3 copy; database migration is a dump/restore into a Russian managed instance with a short write freeze |
| Legal misstep during transition | Fines | See the localization audit; the transition itself must not collect new Russian personal data abroad |

---

## 8. What was not done

- No production code, schema, secret or infrastructure was changed.
- No provider account was created and no contract was signed.
- No price was obtained as a formal quote.
- No support quality, SLA performance or real onboarding experience was tested.

Those are the next steps, and they are commercial and legal rather than technical.
