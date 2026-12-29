// The customer account centre: the export document's shape and the account-closure guards.
//
// These are the parts that must be right without a database in front of them: what leaves the app in
// an export, and when an account may be closed. The server functions that use them are checked for
// the rules they must never drop (a signed-in caller, and a user id taken from the session only).

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  EXPORT_FORMAT,
  EXPORT_LIMITS,
  EXPORT_VERSION,
  buildAccountExport,
} from "../src/lib/account/data-export.js";
import {
  CLOSURE_CONFIRMATION,
  closureBlockers,
  closureSummary,
  confirmsClosure,
  normaliseConfirmation,
} from "../src/lib/account/closure.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const USER = { id: "u1", email: "customer@example.com", full_name: "Customer", language: "ru" };
const CREDITS = {
  balance: 12,
  reserved: 2,
  available: 10,
  lifetime_purchased: 20,
  lifetime_spent: 8,
  currency: "RUB",
};

test("the export is versioned and carries the account and its credits", () => {
  const result = buildAccountExport({ user: USER, credits: CREDITS, exportedAt: "2026-01-01T00:00:00.000Z" });
  assert.equal(result.format, EXPORT_FORMAT);
  assert.equal(result.version, EXPORT_VERSION);
  assert.equal(result.exported_at, "2026-01-01T00:00:00.000Z");
  assert.equal(result.account.email, "customer@example.com");
  assert.equal(result.account.language, "ru");
  assert.equal(result.credits.available, 10);
  assert.equal(result.credits.currency, "RUB");
  assert.deepEqual(result.projects, []);
});

test("only whitelisted fields leave the app", () => {
  const result = buildAccountExport({
    user: { ...USER, session_token: "secret-token" },
    credits: CREDITS,
    projects: [{ id: "p1", name: "Teaser", internal_secret: "do-not-export", ai_brief: "private brief" }],
    media: [{ id: "m1", project_id: "p1", name: "clip.mp4", file_uri: "private://clip.mp4", checksum: "abc" }],
  });
  const json = JSON.stringify(result);
  assert.ok(!json.includes("do-not-export"));
  assert.ok(!json.includes("secret-token"));
  assert.ok(!json.includes("private brief"));
  assert.ok(!json.includes("abc"));
  assert.equal(result.projects[0].name, "Teaser");
  assert.equal(result.media[0].file_uri, "private://clip.mp4");
});

test("collections are bounded so one account cannot return an unbounded document", () => {
  const many = Array.from({ length: EXPORT_LIMITS.projects + 25 }, (_, index) => ({
    id: `p${index}`,
    name: `Project ${index}`,
  }));
  const result = buildAccountExport({ user: USER, credits: CREDITS, projects: many });
  assert.equal(result.projects.length, EXPORT_LIMITS.projects);
});

test("missing numbers never become NaN in an export", () => {
  const result = buildAccountExport({ user: USER, credits: {}, projects: [{ id: "p1", duration_seconds: null }] });
  assert.equal(result.credits.balance, 0);
  assert.equal(result.credits.reserved, 0);
  assert.equal(result.projects[0].duration_seconds, 0);
});

test("closing an account needs the exact typed word", () => {
  assert.equal(CLOSURE_CONFIRMATION, "DELETE");
  assert.equal(normaliseConfirmation("  delete "), "DELETE");
  assert.equal(confirmsClosure("DELETE"), true);
  assert.equal(confirmsClosure(" delete "), true);
  assert.equal(confirmsClosure("delete my account"), false);
  assert.equal(confirmsClosure(""), false);
  assert.equal(confirmsClosure(undefined), false);
});

test("an account with a running job cannot be closed", () => {
  assert.deepEqual(closureBlockers({ jobs: [{ status: "completed" }] }), []);
  assert.deepEqual(closureBlockers({ jobs: [] }), []);
  assert.deepEqual(closureBlockers({}), []);
  for (const status of ["queued", "downloading", "analysing", "rendering", "uploading", "cleaning"]) {
    assert.deepEqual(closureBlockers({ jobs: [{ status }] }), ["job_running"], status);
  }
});

test("the closure summary reports what was erased", () => {
  assert.deepEqual(closureSummary({ projects: 3, media: 7 }), { projects: 3, media: 7 });
  assert.deepEqual(closureSummary({}), { projects: 0, media: 0 });
});

test("every account server function requires a signed-in caller", () => {
  const source = read("src/lib/account-fns.js");
  const functions = source.match(/createServerFn\(/g) ?? [];
  const guards = source.match(/middleware\(\[requireUser\]\)/g) ?? [];
  assert.equal(functions.length, 3);
  assert.equal(guards.length, functions.length);
});

test("the account functions never take a user id from the request", () => {
  const source = read("src/lib/account-fns.js");
  assert.ok(source.includes("context.user.id"), "reads the caller from the session");
  assert.ok(!/data\.userId/.test(source), "no user id is read from the payload");
  assert.ok(!/userId: z\./.test(source), "no user id is accepted as input");
});

test("erasure is scoped to the caller's own records", () => {
  const source = read("src/lib/account-fns.js");
  assert.ok(source.includes("deleteMany({ created_by_id: userId })"), "projects by owner id");
  assert.ok(source.includes("deleteMany({ user_id: userId })"), "notifications by user id");
  assert.ok(source.includes("project_id: { $in: projectIds }"), "project-scoped child rows");
});

test("the account page is behind the signed-in layout", () => {
  const page = read("src/routes/_authed/account.jsx");
  assert.ok(page.includes('createFileRoute("/_authed/account")'));
  assert.ok(!page.includes("requireOwnerRoute"), "customers can open their own account");
  const shell = read("src/components/shell/AppShell.jsx");
  assert.ok(shell.includes('to: "/account"'), "the account link is in the shared navigation");
});