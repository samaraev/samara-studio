# Customer editing and review experience

The customer-facing surface added in this phase. Everything here reads stored records; nothing
claims engine capability that has not been reported.

## Where it lives

- Review page: `/review/:projectId` (`src/routes/_authed/review.$projectId.jsx`).
- Opened from the project page ("Edit review") and from the dashboard's "Waiting for your review"
  block.
- Server functions: `src/lib/review-fns.js` — `getProjectReview`, `requestRevision`,
  `approveProposal`, `markNotificationsRead`. Every one requires a signed-in caller and proves
  project ownership with the caller's own client before any service-role read.
- Records: `EditProposal`, `RevisionRequest`, `CustomerNotification`.

## The flow the customer sees

1. Upload footage on the project page (progress comes from the existing direct-upload path).
2. Start an edit. The processing machine claims the job and returns an EDL.
3. The EDL becomes a versioned proposal (`recordProposal`). The customer is notified once.
4. The review page shows the stage strip, the preview (or an honest "no rendered preview yet"),
   the hook, the kept and removed sections, and the captions.
5. The customer asks for changes: a different hook, a restored section, a caption correction, or
   free text. Each request references the proposal version it was written for.
6. The customer approves the newest version. Approval is recorded on the proposal and mirrored on
   the project (`project_meta.approved_proposal_version`).
7. Only after approval may a final render be queued. The render is produced by the existing worker
   and appears as a download when the project has a delivered output.

## What is deliberately marked pending

The engine has not yet been observed returning any of these, so the interface says so instead of
inventing them:

- Alternative hooks (`review.hook.noAlternatives`).
- Removed sections and restoration (`review.structure.pending`).
- Captions and word timings (`review.captions.empty`, `review.captions.noWords`).
- Explanations for significant edits (`review.structure.noReason`).
- A rendered proposal preview (`review.preview.pending`).

A proposal produced by the labelled test worker carries `source: test_worker`, `simulated: true`
and a visible warning banner. It exercises the review flow end to end without pretending the
footage was analysed.

## Versioning rules in the product

- A proposal is immutable. A new cut is a new version; the previous `awaiting_review` or
  `approved` version becomes `superseded`.
- Approving a superseded version is refused with a clear message.
- Revision requests are bound to a version and are deduplicated by content.
- When a new version arrives, open revisions of the previous version are marked `applied` against
  it, and the customer receives one `revision_completed` notification.

## Notifications

In-app notifications are stored per customer with `dedupe_key`, so the same event can never
notify twice. English and Russian copy lives in `src/lib/notifications/messages.js` and follows
the project's language.

Email is **not delivered**: no provider is connected. Each notification is stored with
`email_status: "pending_provider"`, and `src/lib/notifications/email-provider.js` is the hand-off
point for a real provider. Nothing in the app claims an email was sent.

## Credits

Revisions and approvals cost nothing and never touch the ledger. Final renders use the existing
hold/settle path unchanged. Failed or cancelled work releases its hold exactly as before.

## Known limits

- No real Rust engine has produced a proposal, so engine-side fields are contract-only.
- The review page signs the project's delivered preview; a proposal-specific preview render is not
  produced yet.
- Responsive layout was built for desktop, tablet and mobile, and checked structurally; no browser
  screenshot pass has been recorded.
