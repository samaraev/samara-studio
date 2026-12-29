# Samara Engine Integration Contract v2

Status: **defined and enforced on the Samara side; not yet exercised by the Rust engine.**
No Rust source, report schema or production entry point has been inspected in this phase, so
every engine-facing field below is a contract requirement, not an observation of what the
engine already emits. Until a real engine returns a valid proposal and a verified output,
the integration must be described as *contract-only*.

This document adds the customer review layer on top of the existing
[Engine Telemetry Contract v1](./engine-telemetry-contract.md). Nothing in worker API v5
(authentication, claiming, lease, retries, lifecycle transitions) changes.

## 1. Versioning rules

- Each contract carries its own `contract_version`. v2 documents in this phase: `2`.
- A producer may add optional fields at any time; a consumer must ignore fields it does not know.
- Removing a field, changing a type, or changing meaning requires a new major version.
- A consumer that receives an unknown major version rejects the message with
  `error_category: "contract_version"` and does not partially apply it.
- Samara stores the version it validated (`ProcessingAttempt.contract_version`,
  `EditProposal.contract_version`) so a later reader knows which rules applied.
- Timestamps are ISO-8601 UTC strings (`YYYY-MM-DDTHH:MM:SS.sssZ`). Durations are seconds as
  numbers; frame values are integers at the project's `fps`. Object references are storage
  URIs or keys, never local paths.

## 2. The eight contracts

### 2.1 VideoUnderstandingReport (v2)

What the engine learned about the source material. Optional in the product: a proposal can be
produced without it, and the review screen then says the explanation is unavailable.

| field | type | required | notes |
| --- | --- | --- | --- |
| `report_id` | string | yes | producer-assigned, stable per analysis |
| `project_id` | string | yes | Samara project id |
| `sources` | array | yes | `{media_id, duration_seconds, width, height, fps}` |
| `transcript` | object | no | `{language, segments:[{start,end,text,words:[{w,start,end}]}]}` |
| `scenes` | array | no | `{start, end, description, energy}` |
| `silences` | array | no | `{start, end}` |
| `summary` | object | no | `{en, ru}` human-readable analysis summary |
| `models` | array | no | `{id, version}` actually used |

Validation: every timestamp `end > start`; `sources[].media_id` must exist on the project.
Idempotency: re-sending the same `report_id` with identical content is a no-op; different
content under the same id is rejected.

### 2.2 EditProposal (v2) — implemented

What the customer reviews. Stored as an immutable `EditProposal` record per version.

| field | type | required | notes |
| --- | --- | --- | --- |
| `contract_version` | number | yes | `2` |
| `project_id` | string | yes | |
| `version` | number | yes | assigned by Samara, strictly increasing per project |
| `status` | enum | yes | `awaiting_review`, `approved`, `superseded`, `rejected` |
| `source` | enum | yes | `engine`, `test_worker`, `manual` |
| `engine_ref` | string | no | engine job/attempt reference |
| `fps` | number | yes | frame rate the frame fields use |
| `hook` | object | no | `{segment_id, start, end, text, reason, score}` |
| `hook_alternatives` | array | no | same shape as `hook` |
| `segments` | array | yes | `{id, index, start, end, source_id, source_label, reason, text}` |
| `removed` | array | no | `{id, start, end, source_id, reason, restorable}` |
| `captions` | array | no | `{id, start, end, text, words:[{text,start,end}]}` |
| `summary` | object | no | `{en, ru}` explanation of the significant edits |
| `capabilities` | object | yes | derived, tells the UI what is genuinely supported |
| `preview_uri` | string | no | rendered preview, if any |
| `simulated` | boolean | yes | `true` only for the labelled test worker |
| `fingerprint` | string | yes | content hash, used for idempotency |

Rules:
- A new proposal never edits an older one. Creating version *n+1* marks every earlier
  `awaiting_review` or `approved` proposal `superseded` and points `superseded_by` at the new one.
- Identical content (same `fingerprint`) is never stored twice.
- `capabilities` is computed from what the engine actually sent. Missing hook alternatives,
  removed sections, reasons or captions become `false`, and the review screen shows "pending"
  instead of inventing an explanation.
- An empty timeline is rejected before storage.

### 2.3 RevisionRequest (v2) — implemented

A customer instruction tied to one proposal version.

| field | type | required | notes |
| --- | --- | --- | --- |
| `project_id` | string | yes | |
| `proposal_id` | string | yes | the version the customer was looking at |
| `proposal_version` | number | yes | denormalized for display |
| `kind` | enum | yes | `hook`, `restore`, `captions`, `free_text` |
| `text` | string | no | customer's own words, max 2000 characters |
| `target_id` | string | no | segment, removed section, alternative hook or caption id |
| `status` | enum | yes | `submitted`, `in_progress`, `applied`, `rejected` |
| `idempotency_key` | string | yes | derived from project, proposal, kind, text, target |

Rules: only the newest proposal version can receive a revision; a superseded or rejected
proposal refuses it. The same request repeated returns the stored one (`duplicate: true`).
No revision cost exists in the commercial system, so a revision never reserves or charges credits.

### 2.4 ApprovedEdit (v2) — implemented

The customer's approval of one proposal version.

| field | type | required | notes |
| --- | --- | --- | --- |
| `proposal_id` | string | yes | approved version |
| `proposal_version` | number | yes | |
| `approved_by_email` | string | yes | from the authenticated session |
| `approved_at` | timestamp | yes | |

Stored on the proposal (`status: approved`, `approved_at`, `approved_by_email`) and mirrored on
`Project.project_meta` as `approved_proposal_id`, `approved_proposal_version`, `approved_at`.
Approval of anything but the newest version is refused. Approval is required before a
`final_render` job may be queued; the render endpoint refuses while a proposal awaits review.

### 2.5 RenderJob (v2)

Unchanged from worker API v5 for authentication, claiming and lifecycle. v2 adds the
customer-facing intent: `kind: final_render` requires an approved proposal.

### 2.6 RenderResult (v2)

Unchanged telemetry from v1 (duration, container, codec, resolution, frame rate, size,
checksum). A measured duration alone still never proves a produced file.

### 2.7 OutputManifest (v2) — implemented on the Samara side

| field | type | required | notes |
| --- | --- | --- | --- |
| `output_key` | string | yes | storage key of the delivered file |
| `size_bytes` | number | yes | must be non-zero |
| `sha256` | string | no | compared when the bucket returns a checksum |
| `duration_seconds` | number | yes | |
| `container` | string | no | e.g. `mp4` |
| `codec` | string | no | e.g. `h264` |
| `resolution` | object | no | `{width, height}` |
| `fps` | number | no | |
| `render_completed` | boolean | yes | |
| `upload_completed` | boolean | yes | |
| `readable` | boolean | no | engine-declared decode probe |

Settlement follows the existing `output_verification` policy (`required` by default). Customer
download is informational and never a settlement precondition.

### 2.8 ErrorReport (v2)

| field | type | required | notes |
| --- | --- | --- | --- |
| `job_id` | string | yes | |
| `attempt_id` | string | yes | |
| `attempt_number` | number | yes | validated against the authoritative retry sequence |
| `error_category` | string | yes | bounded vocabulary, not free text |
| `error_message` | string | no | max 2000 characters |
| `retryable` | boolean | yes | |
| `reported_at` | timestamp | yes | |

Failed work releases the credit hold under the existing rules; it never charges.

## 3. The twelve states

Derived only from stored records (`src/lib/review/stage.js`):

1. `source_uploaded` — a `MediaAsset` exists.
2. `analysis_started` — the job is `analysing`.
3. `understanding_complete` — analysis reported, no proposal yet.
4. `proposal_generated` — an `EditProposal` exists.
5. `review_required` — the newest proposal is `awaiting_review`.
6. `revision_requested` — an open `RevisionRequest` exists for the newest proposal.
7. `approved` — the newest proposal is `approved`.
8. `rendering` — a job is `rendering`.
9. `rendering_completed` — the job completed, nothing uploaded yet.
10. `output_uploaded` — the job is `uploading` with a result URI.
11. `output_verified` — the job is `cleaning` after upload evidence.
12. `delivery_available` — `Project.preview_uri` plus a completed job with a result.

Rendering completion is never reported as upload or delivery.

## 4. What is implemented, simulated, or pending

| area | status |
| --- | --- |
| Proposal storage, versioning, supersession, idempotency | implemented, unit-tested |
| Revision requests with version binding and deduplication | implemented, unit-tested |
| Approval of the newest version only | implemented, unit-tested |
| Render gated on approval | implemented |
| Stage derivation | implemented, unit-tested |
| In-app customer notifications with deduplication | implemented, unit-tested (copy and keys) |
| Email delivery | **not connected** — `email_status: pending_provider`; provider interface prepared |
| Engine-reported hooks, alternatives, removals, captions, reasons | **contract-only** — no Rust engine has produced them yet |
| Proposal from the real engine | **not exercised** — only the labelled test worker produces a proposal (marked `simulated`) |
| Output verification and settlement | unchanged from the previous phase; still not demonstrated with a real engine |

## 5. Compatibility and idempotency summary

- Replaying a proposal with the same fingerprint returns the stored record and changes nothing.
- Replaying a revision with the same key returns the stored record (`duplicate: true`).
- Approving an already-approved newest version returns `already: true`; approving an obsolete
  version is refused.
- Replaying a terminal job notification is deduplicated by `dedupe_key`.
- Recovery and settlement keep their existing idempotent rules; no second billing system exists.
