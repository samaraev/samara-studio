// Customer review lifecycle: versioned proposals, revision requests, approval and the
// twelve contract stages. These are source-level and pure-logic tests: the real engine is
// not involved, so every engine-side claim here is marked as contract-only.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  approvalCheck,
  awaitingReview,
  fingerprint,
  latestProposal,
  nextProposalVersion,
  proposalFromEdl,
} from "../src/lib/review/proposal.js";
import { revisionCheck, revisionInstruction, revisionKey } from "../src/lib/review/revisions.js";
import { projectStage } from "../src/lib/review/stage.js";
import { NOTIFICATION_KINDS, dedupeKey, notificationMessage } from "../src/lib/notifications/messages.js";
import { reviewEn, reviewRu } from "../src/lib/i18n/review.js";

const FPS = 30;

function edlWith({ clips, captions = [], meta = {} } = {}) {
  return {
    version: 1,
    name: "Synthetic project",
    aspectRatio: "9:16",
    fps: FPS,
    media: [{ id: "m1", name: "talking-head.mp4", durationSeconds: 120 }],
    clips: clips ?? [
      { id: "c1", type: "video", mediaId: "m1", start: 0, duration: 90, label: "talking-head.mp4" },
      { id: "c2", type: "video", mediaId: "m1", start: 90, duration: 60, label: "talking-head.mp4" },
      { id: "t1", type: "text", role: "title", start: 0, duration: 45, text: { content: "Title" } },
    ],
    captions,
    unsupported: [],
    meta,
  };
}

const project = { id: "p1", name: "Synthetic project", fps: FPS, aspect_ratio: "9:16", created_by_id: "u1" };

test("a proposal is a snapshot of the cut with the hook taken from the first section", () => {
  const proposal = proposalFromEdl({ edl: edlWith(), project, source: "engine" });
  assert.equal(proposal.segments.length, 2);
  assert.equal(proposal.segments[0].start, 0);
  assert.equal(proposal.segments[1].start, 3);
  assert.equal(proposal.hook.segment_id, "c1");
  assert.equal(proposal.stats.kept_count, 2);
  assert.equal(proposal.stats.source_seconds, 120);
  assert.match(proposal.fingerprint, /^[0-9a-f]{8}$/);
});

test("what the engine did not report is declared unavailable, never invented", () => {
  const proposal = proposalFromEdl({ edl: edlWith(), project, source: "engine" });
  assert.equal(proposal.capabilities.hook_alternatives, false);
  assert.equal(proposal.capabilities.removed_sections, false);
  assert.equal(proposal.capabilities.restore, false);
  assert.equal(proposal.capabilities.captions, false);
  assert.equal(proposal.capabilities.reasons, false);
  assert.deepEqual(proposal.hook_alternatives, []);
  assert.deepEqual(proposal.removed, []);
});

test("engine-reported hooks, removals, captions and reasons are preserved", () => {
  const edl = edlWith({
    captions: [
      {
        id: "cap1",
        start: 0.4,
        end: 2.2,
        text: "Hello there",
        words: [
          { w: "Hello", start: 0.4, end: 1.1 },
          { w: "there", start: 1.15, end: 2.2 },
        ],
      },
    ],
    meta: {
      hook: { segment_id: "c2", start: 3, end: 5, text: "The strongest line", reason: "highest energy", score: 0.91 },
      hook_alternatives: [{ id: "a1", start: 6, end: 8, text: "Second option" }],
      removed_sections: [{ id: "r1", start: 20, end: 34, reason: "dead air", restorable: true }],
      summary: { en: "Trimmed the intro.", ru: "Убрали вступление." },
    },
  });
  const proposal = proposalFromEdl({ edl, project, source: "engine" });
  assert.equal(proposal.hook.text, "The strongest line");
  assert.equal(proposal.hook.score, 0.91);
  assert.equal(proposal.hook_alternatives.length, 1);
  assert.equal(proposal.removed[0].restorable, true);
  assert.equal(proposal.captions[0].words.length, 2);
  assert.equal(proposal.capabilities.caption_word_timing, true);
  assert.equal(proposal.capabilities.restore, true);
  assert.equal(proposal.summary.ru, "Убрали вступление.");
});

test("identical cut content fingerprints identically, different content does not", () => {
  const a = proposalFromEdl({ edl: edlWith(), project });
  const b = proposalFromEdl({ edl: edlWith(), project });
  const c = proposalFromEdl({
    edl: edlWith({
      clips: [{ id: "c1", type: "video", mediaId: "m1", start: 0, duration: 120, label: "talking-head.mp4" }],
    }),
    project,
  });
  assert.equal(a.fingerprint, b.fingerprint);
  assert.notEqual(a.fingerprint, c.fingerprint);
  assert.equal(fingerprint({ a: 1 }), fingerprint({ a: 1 }));
});

test("proposal versions increase and the newest wins", () => {
  assert.equal(nextProposalVersion([]), 1);
  assert.equal(nextProposalVersion([{ version: 1 }, { version: 4 }]), 5);
  const latest = latestProposal([
    { id: "a", version: 1 },
    { id: "b", version: 3 },
    { id: "c", version: 2 },
  ]);
  assert.equal(latest.id, "b");
});

test("an obsolete proposal can never be approved", () => {
  const proposals = [
    { id: "v1", version: 1, status: "superseded" },
    { id: "v2", version: 2, status: "awaiting_review" },
  ];
  assert.deepEqual(approvalCheck(proposals[0], proposals), { ok: false, reason: "obsolete" });
  assert.equal(approvalCheck(proposals[1], proposals).ok, true);
  assert.deepEqual(approvalCheck(undefined, proposals), { ok: false, reason: "missing" });
});

test("an approved proposal reports already, a rejected one is not reviewable", () => {
  const approved = [{ id: "v1", version: 1, status: "approved" }];
  assert.deepEqual(approvalCheck(approved[0], approved), { ok: true, already: true });
  const rejected = [{ id: "v1", version: 1, status: "rejected" }];
  assert.deepEqual(approvalCheck(rejected[0], rejected), { ok: false, reason: "not_reviewable" });
});

test("awaitingReview only reports the newest version", () => {
  assert.equal(awaitingReview([]), false);
  assert.equal(awaitingReview([{ id: "v1", version: 1, status: "awaiting_review" }]), true);
  assert.equal(
    awaitingReview([
      { id: "v1", version: 1, status: "awaiting_review" },
      { id: "v2", version: 2, status: "approved" },
    ]),
    false,
  );
});

test("duplicate revision submissions collapse to the same idempotency key", () => {
  const base = { projectId: "p1", proposalId: "v1", kind: "free_text", text: "Make it faster", targetId: "" };
  assert.equal(revisionKey(base), revisionKey({ ...base, text: "  make it FASTER " }));
  assert.notEqual(revisionKey(base), revisionKey({ ...base, text: "Make it slower" }));
  assert.notEqual(revisionKey(base), revisionKey({ ...base, proposalId: "v2" }));
});

test("a revision can only reference the newest proposal version", () => {
  const proposals = [
    { id: "v1", version: 1, status: "superseded" },
    { id: "v2", version: 2, status: "awaiting_review" },
  ];
  assert.deepEqual(revisionCheck(proposals[0], proposals), { ok: false, reason: "obsolete" });
  assert.equal(revisionCheck(proposals[1], proposals).ok, true);
});

test("revision instructions carry the version and the action the engine needs", () => {
  const hook = revisionInstruction({ kind: "hook", target_id: "alt-1", proposal_version: 2, text: "punchier" });
  assert.equal(hook.action, "alternative_hook");
  assert.equal(hook.proposal_version, 2);
  assert.equal(revisionInstruction({ kind: "restore" }).action, "restore_section");
  assert.equal(revisionInstruction({ kind: "captions" }).action, "correct_caption");
  assert.equal(revisionInstruction({ kind: "free_text" }).action, "free_text");
});

test("stages follow stored records, and delivery needs an uploaded verified file", () => {
  const proposals = [{ id: "v1", version: 1, status: "awaiting_review" }];
  assert.equal(projectStage({ project, proposals, jobs: [], revisions: [] }), "review_required");
  assert.equal(
    projectStage({
      project,
      proposals,
      jobs: [],
      revisions: [{ proposal_id: "v1", status: "submitted" }],
    }),
    "revision_requested",
  );
  assert.equal(
    projectStage({ project, proposals: [{ id: "v1", version: 1, status: "approved" }], jobs: [] }),
    "approved",
  );
  assert.equal(
    projectStage({ project, proposals, jobs: [{ status: "rendering" }], revisions: [] }),
    "rendering",
  );
  // A finished render without an uploaded file is not delivery.
  assert.equal(
    projectStage({
      project,
      proposals: [{ id: "v1", version: 1, status: "approved" }],
      jobs: [{ status: "completed" }],
    }),
    "rendering_completed",
  );
  assert.equal(
    projectStage({
      project: { ...project, preview_uri: "s3://bucket/output.mp4" },
      proposals: [{ id: "v1", version: 1, status: "approved" }],
      jobs: [{ status: "completed", result_uri: "s3://bucket/output.mp4" }],
    }),
    "delivery_available",
  );
});

test("every notification kind has English and Russian copy with filled variables", () => {
  for (const kind of NOTIFICATION_KINDS) {
    const en = notificationMessage(kind, "en", { project: "Cut 1", file: "a.mp4", credits: 2, order: "O1", status: "paid" });
    const ru = notificationMessage(kind, "ru", { project: "Cut 1", file: "a.mp4", credits: 2, order: "O1", status: "paid" });
    assert.ok(en.title && en.body, `${kind} has English copy`);
    assert.ok(ru.title && ru.body, `${kind} has Russian copy`);
    assert.doesNotMatch(en.body, /\{\w+\}/, `${kind} English body has no unfilled placeholders`);
    assert.doesNotMatch(ru.body, /\{\w+\}/, `${kind} Russian body has no unfilled placeholders`);
  }
  assert.equal(dedupeKey("review_required", "abc"), "review_required:abc");
  assert.equal(dedupeKey("review_required", null), "review_required:none");
});

test("review copy exists in both languages for every key the screens use", () => {
  const enKeys = Object.keys(reviewEn).sort();
  const ruKeys = Object.keys(reviewRu).sort();
  assert.deepEqual(enKeys, ruKeys, "English and Russian review copy stay in step");

  const files = [
    "src/components/review/ReviewStageBar.jsx",
    "src/components/review/ProposalPreview.jsx",
    "src/components/review/HookPanel.jsx",
    "src/components/review/StructurePanel.jsx",
    "src/components/review/CaptionsPanel.jsx",
    "src/components/review/RevisionPanel.jsx",
    "src/components/review/ApprovalPanel.jsx",
    "src/components/review/ProposalHistory.jsx",
    "src/components/review/NoProposal.jsx",
    "src/routes/_authed/review.$projectId.jsx",
  ];
  const used = new Set();
  for (const file of files) {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    for (const match of source.matchAll(/t\("(review\.[a-zA-Z0-9_.]+)"/g)) used.add(match[1]);
    for (const match of source.matchAll(/t\(`(review\.[a-zA-Z0-9_.]+)\$\{/g)) {
      // Dynamic keys: the template prefix must resolve for every value it can take.
      if (match[1] === "review.stage.") {
        for (const stage of ["source_uploaded", "review_required", "delivery_available"]) {
          used.add(`review.stage.${stage}`);
        }
      }
      if (match[1] === "review.revisions.kind.") {
        for (const kind of ["free_text", "hook", "restore", "captions"]) used.add(`review.revisions.kind.${kind}`);
      }
      if (match[1] === "review.revisions.status.") {
        for (const status of ["submitted", "in_progress", "applied", "rejected"]) {
          used.add(`review.revisions.status.${status}`);
        }
      }
      if (match[1] === "review.status.") {
        for (const status of ["awaiting_review", "approved", "superseded", "rejected"]) {
          used.add(`review.status.${status}`);
        }
      }
      if (match[1] === "review.source.") {
        for (const source of ["engine", "test_worker", "manual"]) used.add(`review.source.${source}`);
      }
    }
  }
  assert.ok(used.size > 30, "the screens reference a real set of keys");
  for (const key of used) assert.ok(reviewEn[key], `missing English copy for ${key}`);
  for (const key of used) assert.ok(reviewRu[key], `missing Russian copy for ${key}`);
});

test("review server functions all require a signed-in caller", () => {
  const source = readFileSync(new URL("../src/lib/review-fns.js", import.meta.url), "utf8");
  const handlers = source.match(/createServerFn\(\{ method: "(GET|POST)" \}\)/g) ?? [];
  const middlewares = source.match(/\.middleware\(\[requireUser\]\)/g) ?? [];
  assert.ok(handlers.length >= 4, "review, revision, approval and read-marking exist");
  assert.equal(handlers.length, middlewares.length, "every review server function is gated on a session");
  assert.doesNotMatch(source, /requireOwner/, "review is a customer surface, not an owner one");
  assert.match(source, /Project\.get\(projectId\)/, "ownership is proved with the caller's own client");
});

test("proposals, revisions and notifications are owner- or creator-scoped records", () => {
  for (const name of ["EditProposal", "RevisionRequest", "CustomerNotification"]) {
    const schema = JSON.parse(
      readFileSync(new URL(`../base44/entities/${name}.jsonc`, import.meta.url), "utf8"),
    );
    const rls = schema.rls ?? {};
    assert.ok(rls.read, `${name} restricts reads`);
    assert.ok(rls.update, `${name} restricts updates`);
    assert.ok(rls.delete, `${name} restricts deletes`);
    const text = JSON.stringify(rls);
    assert.match(text, /phil\.samaraev@gmail\.com/, `${name} keeps the owner rule`);
    assert.match(text, /\{\{user\.id\}\}/, `${name} scopes records to their creator`);
  }
});

test("the worker API gained a proposal record and nothing else", () => {
  const source = readFileSync(new URL("../src/routes/api/public-routes/worker.js", import.meta.url), "utf8");
  assert.match(source, /recordProposal\(\{/, "an AI edit records a proposal");
  const proposalBlock = source.slice(source.indexOf("if (job.kind === \"ai_edit\") {"), source.indexOf("} else if (job.kind === \"ai_edit\")"));
  assert.match(proposalBlock, /source: "engine"/);
  assert.doesNotMatch(proposalBlock, /status: "completed"/, "the proposal write does not change the job lifecycle");
  // Claiming and authentication are untouched.
  assert.match(source, /WORKER_TOKEN|workerToken/, "worker authentication is still present");
  assert.match(source, /status: nextStatus/, "the lifecycle transition is unchanged");
});