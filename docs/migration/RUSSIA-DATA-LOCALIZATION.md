# Samara Studio — Russian Data Localization Audit

**Status:** read-only audit. No production code, schema, secret or infrastructure was changed.
**Audit date:** 29 December 2026.
**This is not legal advice.** It is an engineering inventory and a list of questions for qualified Russian counsel. Several findings below can only be settled by a lawyer, and those are marked as such.

---

## 1. Why this matters now

The primary market is Russia. Russian personal-data law does not care where the operator is registered: if the operator processes the personal data of Russian citizens, the localization rules apply. Samara Studio today stores customer accounts, projects, uploaded video and payment records on infrastructure outside Russia. That is the gap this document quantifies.

---

## 2. Legal framework as it stands

| Instrument | What it requires | Relevance to Samara |
| --- | --- | --- |
| **152-ФЗ «О персональных данных»**, art. 18(5), as amended by **23-ФЗ of 28.02.2025**, in force **1 July 2025** | Primary placement (first collection and recording) of Russian citizens' personal data must happen **on the territory of the Russian Federation**. Data may subsequently be transferred abroad subject to the cross-border rules. | The account record, the uploaded media and the project metadata are all first collected from a Russian customer. They must be written to a Russian database first. |
| **152-ФЗ**, art. 12 (cross-border transfer), tightened by **420-ФЗ** from **30 May 2025** | Transfer abroad requires prior notification to Roskomnadzor, and in defined cases a permission; transfers to countries without adequate protection can be prohibited. | Any flow that sends data to a foreign processor is a cross-border transfer, not a technical detail. |
| **КоАП РФ art. 13.11**, amended from **30 May 2025** | Fines for processing without a lawful basis, for failure to notify Roskomnadzor of processing (reported up to **300 000 ₽**), and graduated fines for data breaches (**5–10 m ₽** for 10k–100k data subjects, **15–20 m ₽** above that or for biometric data, turnover-based **1–3 % of annual revenue** for repeat breaches, floor 20 m ₽, cap 500 m ₽). The 50 % prompt-payment discount was removed. | The financial exposure is larger than the engineering cost of doing this properly. |
| **152-ФЗ**, breach notification | Notification to Roskomnadzor within **24 hours** of a breach being detected. | The product needs a documented incident path, not only an error log. |
| **54-ФЗ** | Fiscal receipts for payments taken from individuals, via an OFD. | Every evaluated payment provider supports this; the merchant still has to configure it. |
| **Advertising law (38-ФЗ)** and **recommendation-technology rules** | Apply to marketing and to any recommendation feed. | Out of scope for this audit; flagged for counsel. |

Confidence: the dates and the substance of the 2025 amendments are **Reported** consistently across legal-press sources; the exact fine bands should be confirmed against the current КоАП text by counsel before being quoted to a customer or investor.

---

## 3. What personal data Samara Studio actually holds

Inventory taken from the live entity schemas. "Category" follows the usual 152-ФЗ reading; the classification itself should be confirmed by counsel.

| Entity | Fields that are personal data | Category | Where it lives today |
| --- | --- | --- | --- |
| `User` | `email`, `full_name`, `id`, `role`, auth provider identifiers | Ordinary personal data | Base44 auth/DB (outside Russia) |
| `Project` | `name`, `description`, `ai_brief` (free text, may contain names or personal context), `created_by_id` | Ordinary; free-text fields are the risk | Base44 DB (outside Russia) |
| `MediaAsset` | `file_uri`, `storage_key`, `name`, `waveform`, `silences`, `scene_cuts` | **Video and audio of identifiable people** — potentially biometric if used to establish identity; at minimum personal data | Tigris / S3 (outside Russia) |
| `UploadSession` | upload metadata, storage keys | Ordinary | Base44 DB |
| `RenderJob`, `ProcessingAttempt`, `WorkerLog` | payload snapshots that can embed project text and media references | Ordinary, but inherits project content | Base44 DB; processing on the owner's Windows machine |
| `EditProposal`, `RevisionRequest` | hook text, segment text, captions, free-text revision instructions | Ordinary | Base44 DB |
| `CustomerNotification` | `email`, `title`, `body` | Ordinary | Base44 DB |
| `Order`, `TokenAccount`, `TokenTransaction`, `PromoRedemption`, `Referral` | `email`, `user_id`, amounts, provider references | Ordinary; financial records with statutory retention | Base44 DB |
| `AuditLog` | `actor_email`, action details | Ordinary | Base44 DB |
| Payment card data | **never stored** — tokenised at the provider | — | Provider |
| `EngineCredential`, `Worker` | `created_by_email`, secrets (not personal data per se) | Administrative | Base44 DB / app secrets |

**Not present, and should stay absent:** passport data, SNILS, INN of individuals, health data, biometric templates used for identification, children's data.

**Two nuances for counsel:**

1. **Video of faces.** A recording is not automatically "biometric personal data" under 152-ФЗ; it becomes biometric when used to establish identity. Samara does not do face matching, so the likely classification is ordinary personal data with heightened sensitivity. This must be confirmed, because the penalty bands differ sharply.
2. **Voice.** Same reasoning: audio used to identify a speaker would be biometric; audio transcribed for editing is ordinary.

---

## 4. Where the data is processed today

| Layer | Current location | Personal data involved |
| --- | --- | --- |
| Application runtime | Cloudflare Workers (global edge) | All request payloads in memory |
| Application database | Base44 managed store (outside Russia) | Everything in section 3 |
| Authentication | Base44 auth (outside Russia) | Email, session tokens, password hashes, MFA |
| Media storage | Tigris / S3-compatible bucket (outside Russia) | Source and rendered video, audio |
| AI analysis and rendering | Owner's Windows machine (local) | Full media locally — **this part is already correct** |
| Notifications | In-app records; no email provider connected | Email address, message bodies |
| Error reporting | Base44 managed error capture | Stack traces, possibly request context |
| Payments | Not connected | — |

The single largest residency problem is not the model or the renderer. It is the **database, the auth store and the media bucket**.

---

## 5. The localization requirement, applied

| Data | Must be first recorded in Russia? | May it be transferred abroad? | Consequence |
| --- | --- | --- | --- |
| Customer account (email, name) | **Yes** | Only under art. 12 with prior notification, and not to a jurisdiction Roskomnadzor has not cleared | The auth store must move to a Russian database |
| Project metadata and text | **Yes** | Same | Move with the database |
| Uploaded and rendered media | **Yes** (it is recorded when uploaded) | Same; and it is the largest volume | Move the bucket to a Russian S3 |
| Logs, audit, notifications | **Yes** if they contain identifiers | Same | Keep log retention short and in-country |
| Payment records | **Yes** | Same | Orders and ledger in the Russian database |
| Aggregated, non-identifying statistics | No | Yes | Keep analytics aggregate to minimise exposure |

**Backups count.** A backup is processing. A nightly dump copied to a foreign bucket reintroduces the exact problem the primary database was moved to solve. Backups must land in a Russian region, preferably a second Russian region, and the retention must be documented.

---

## 6. Cross-border flows that exist or would exist

| Flow | Purpose | Status | Required action |
| --- | --- | --- | --- |
| Browser → Base44 runtime (Cloudflare) | Serve the app, run server functions | **Active** | Remove for Russian customers; this is also the Cloudflare degradation problem |
| App → Base44 database | Store all records | **Active** | Move to Russian managed PostgreSQL |
| App → Base44 auth | Sign-in, sessions, MFA | **Active** | Move to a Russian-hosted identity service (self-hosted) |
| Browser/machine → Tigris bucket | Upload and download media | **Active** | Repoint `S3_ENDPOINT` to a Russian bucket and copy objects |
| App → Base44 error capture | Error visibility | **Active** | Replace with a self-hosted sink, or disable for Russian traffic |
| App → Resend (if connected) | Transactional email | Not connected | Use Unisender Go |
| App → PostHog / Sentry (if connected) | Analytics, errors | Not connected | Do not connect for the Russian deployment |
| App → payment provider | Checkout, webhooks | Not connected | Russian PSP only; webhooks terminate in Russia |
| Windows worker → app | Claim jobs, upload output | Active (outbound HTTPS) | Unchanged; the machine is already in Russia |

**The worker is the one component already compliant**: media is analysed and rendered locally, on a machine in Russia, with outbound HTTPS only. That is an architectural asset, not a coincidence.

---

## 7. Target data architecture

```
Russian customer
      │  HTTPS
      ▼
Russian CDN (Selectel / Yandex / VK)         ← TLS terminates in Russia
      │
      ▼
Application runtime in a Russian cloud       ← server functions, webhooks
      │
      ├──► Managed PostgreSQL (Russian region)      accounts, projects, ledger, audit
      ├──► Object storage, S3 (Russian region)      source media, renders
      ├──► Backups (Russian region, second zone)    database dumps, object versioning
      ├──► Email: Unisender Go (Russia)             transactional only
      ├──► Payments: YooKassa / CloudPayments       webhooks terminate in Russia
      └──► Error sink: self-hosted (Russia)         no foreign telemetry

Owner's Windows machine (Russia, local)
      └── outbound HTTPS to the app: claim job → download media → analyse → render → upload
```

Nothing in this diagram requires a foreign service on the critical path. That is the architectural test the requirement sets: *the production system must remain operational if foreign hosting, CDN, analytics or email become unavailable.*

---

## 8. Personal-data processing obligations beyond location

| Obligation | Current state | Required |
| --- | --- | --- |
| Notification to Roskomnadzor of processing (реестр операторов) | Not established | File before collecting Russian customers' data |
| Public privacy policy in Russian | Not present in the product | Publish, link from sign-up and footer |
| Consent that is separate and specific | Registration form consent not evidenced | Add explicit consent at sign-up; separate consent for marketing email |
| Consent for analytics counters | No counters installed | If Metrika is added, gate it behind consent |
| Data-subject requests (access, correction, deletion) | Deletion exists for projects; no formal request path | Add a documented request path and response deadline |
| Retention and destruction | Retention settings and a retention runner exist in the product | Confirm the schedule matches the policy and is enforced |
| Processor agreements (DPA) with the cloud and PSP | None | Sign with the Russian cloud, the PSP and the email provider |
| Breach response within 24 hours | No documented runbook | Write the runbook; test it once |
| Register of processing operations | None | Maintain internally |

---

## 9. Questions that require professional validation

Give these to Russian counsel before launch. Each one changes either the architecture or the paperwork.

1. Does Samara Studio need to be registered as an operator before the first Russian customer, or is there a grace period after launch?
2. Is video of a speaking person "biometric personal data" when no identity matching is performed? What documentation is needed to support that position?
3. For cross-border transfer to a foreign processor that remains in the stack (for example a non-Russian payment provider for non-Russian customers), is a notification or a permission required, and can it be granted per-jurisdiction?
4. Is a self-hosted identity service inside a Russian cloud sufficient for the "primary collection" rule, or does the identity provider itself need to be a Russian legal entity?
5. What must the consent text contain for AI processing of a customer's video, including the fact that processing happens on a private machine rather than a public cloud?
6. Does storing rendered output in Russian object storage for 14 days after download satisfy the destruction requirement, or is a shorter period required?
7. What are the record-keeping obligations for fiscal receipts when packages are sold as prepaid credits rather than as a subscription?
8. Do the referral programme and promo codes create a separate legal obligation (advertising, lottery, or consumer-protection rules)?
9. What is the required content and language of the privacy policy, and does it need to be published as a separate document rather than a page in the app?
10. If the owner's Windows machine is used to process customer media, is that machine a "processor" that needs a contract or a registration, given it is owned by the same person who owns the service?

---

## 10. Pre-launch compliance checklist

- [ ] Operator notification filed with Roskomnadzor.
- [ ] Privacy policy published in Russian, linked from sign-up, footer and the app menu.
- [ ] Explicit consent captured at registration, with a timestamp and version of the consent text stored.
- [ ] Separate opt-in for marketing email.
- [ ] Database, auth, media and backups confirmed to be in a Russian region, verified by IP and by contract.
- [ ] Processor agreements signed with the cloud, the PSP and the email provider.
- [ ] Retention schedule configured and matched to the policy.
- [ ] Data-subject request path documented and reachable.
- [ ] Breach runbook written, with the 24-hour notification step and named responsibility.
- [ ] Cross-border transfer register completed, listing every remaining foreign flow with its legal basis.
- [ ] Analytics counters either absent or consent-gated.
- [ ] Fiscalisation configured at the payment provider.
- [ ] All of the above reviewed by counsel, with the review date recorded.

---

## 11. What this audit did not establish

- It did not verify Base44's own data-processing terms or sub-processor list.
- It did not obtain a legal opinion on any of the questions in section 9.
- It did not confirm whether any specific foreign processor has a Russian data-residency option.
- It did not test deletion, export or a data-subject request end to end.
- It did not change any code, schema, secret or infrastructure setting.

The engineering conclusion is unambiguous: **the product cannot be described as Russia-first while its database, auth store and media bucket sit outside Russia**, regardless of how good the adapter layer is.
