// Owner administration: the customer directory, the support system and suspension.
//
// The rules that must hold without a database are tested directly: what a customer may receive, when
// an account is suspended, and how the directory is searched and paged. The rest are source checks
// for the guarantees the UI must never weaken: the owner gate on every privileged function, internal
// notes in their own owner-only entity, and erasure scoped to the caller.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CUSTOMER_PAGE_SIZE,
  customerRow,
  customerStatus,
  filterCustomers,
  latestActivity,
  paginateCustomers,
} from "../src/lib/admin/customers.js";
import {
  MAX_OPEN_CASES,
  appendReply,
  canOpenAnother,
  countOpen,
  customerView,
  filterCases,
  normaliseReply,
  paginate,
} from "../src/lib/support/cases.js";
import { SUSPENSION_MESSAGE, assertActive, isSuspended } from "../src/lib/account/suspension.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const OWNER_EMAIL = "phil.samaraev@gmail.com";

test("a customer's status is derived, never supplied", () => {
  assert.equal(customerStatus({}), "active");
  assert.equal(customerStatus({ suspended: true }), "suspended");
  assert.equal(customerStatus({ account_closed: true }), "closed");
  assert.equal(customerStatus({ suspended: true, account_closed: true }), "closed");
});

test("a directory row carries no footage and no internal fields", () => {
  const row = customerRow({
    user: {
      id: "u1",
      email: "a@b.c",
      full_name: "A",
      created_date: "2026-01-01T00:00:00.000Z",
      editing_defaults: { secret: true },
      session_token: "nope",
    },
    projects: 2,
    jobs: 3,
    failed: 1,
    wallet: { balance: 5, reserved: 1, lifetime_spent: 9 },
  });
  const json = JSON.stringify(row);
  assert.ok(!json.includes("nope"));
  assert.ok(!json.includes("editing_defaults"));
  assert.equal(row.projects, 2);
  assert.equal(row.balance, 5);
  assert.equal(row.status, "active");
});

test("search matches email, name and the short id only", () => {
  const rows = [
    { id: "abcdef123456", email: "one@example.com", full_name: "Anna" },
    { id: "zzz999888777", email: "two@example.com", full_name: "Boris" },
  ];
  assert.equal(filterCustomers(rows, "anna").length, 1);
  assert.equal(filterCustomers(rows, "TWO@").length, 1);
  assert.equal(filterCustomers(rows, "zzz999").length, 1);
  assert.equal(filterCustomers(rows, "").length, 2);
  assert.equal(filterCustomers(rows, "nothing").length, 0);
});

test("paging is bounded and never returns page zero", () => {
  const rows = Array.from({ length: 40 }, (_, index) => ({ id: `u${index}` }));
  const first = paginateCustomers(rows, 1);
  assert.equal(first.rows.length, CUSTOMER_PAGE_SIZE);
  assert.equal(first.pages, Math.ceil(40 / CUSTOMER_PAGE_SIZE));
  const clamped = paginateCustomers(rows, 999);
  assert.equal(clamped.page, clamped.pages);
  const negative = paginateCustomers(rows, -5);
  assert.equal(negative.page, 1);
});

test("last activity takes the newest stamp", () => {
  assert.equal(
    latestActivity(["2026-01-01T00:00:00.000Z", "2026-03-01T00:00:00.000Z", null]),
    "2026-03-01T00:00:00.000Z",
  );
  assert.equal(latestActivity([]), null);
  assert.equal(latestActivity(["not-a-date"]), null);
});

test("a customer never receives an internal note", () => {
  const view = customerView({
    id: "c1",
    subject: "Render failed",
    message: "It stopped",
    status: "open",
    internal_notes: [{ body: "suspected disk" }],
    notes: [{ body: "suspected disk" }],
  });
  const json = JSON.stringify(view);
  assert.ok(!json.includes("suspected disk"));
  assert.equal(view.subject, "Render failed");
});

test("replies are normalised and capped at a hundred", () => {
  const reply = normaliseReply({ author: "support", email: "x@y.z", body: "hi", at: "2026-01-01" });
  assert.deepEqual(reply, { author: "support", email: "x@y.z", body: "hi", at: "2026-01-01" });
  assert.equal(normaliseReply({ author: "stranger" }).author, "customer");
  let replies = [];
  for (let index = 0; index < 120; index += 1) {
    replies = appendReply(replies, { author: "customer", body: `m${index}` });
  }
  assert.equal(replies.length, 100);
  assert.equal(replies.at(-1).body, "m119");
});

test("a customer may hold at most five open requests", () => {
  const open = Array.from({ length: MAX_OPEN_CASES }, () => ({ status: "open" }));
  assert.equal(countOpen(open), MAX_OPEN_CASES);
  assert.equal(canOpenAnother(open), false);
  assert.equal(canOpenAnother([...open, { status: "resolved" }]), false);
  assert.equal(canOpenAnother([{ status: "resolved" }]), true);
});

test("the owner queue filters by status, priority and text", () => {
  const cases = [
    { id: "aaaaaaaa1", subject: "Upload stuck", email: "a@x.y", status: "open", priority: "high" },
    { id: "bbbbbbbb2", subject: "Credits", email: "b@x.y", status: "resolved", priority: "low" },
  ];
  assert.equal(filterCases(cases, { status: "open" }).length, 1);
  assert.equal(filterCases(cases, { priority: "low" }).length, 1);
  assert.equal(filterCases(cases, { query: "upload" }).length, 1);
  assert.equal(filterCases(cases, { query: "bbbb" }).length, 1);
  assert.equal(filterCases(cases, {}).length, 2);
  const page = paginate(cases, 1, 1);
  assert.equal(page.items.length, 1);
  assert.equal(page.pages, 2);
});

test("suspension applies to customers only", () => {
  assert.equal(isSuspended({ suspended: true }), true);
  assert.equal(isSuspended({ suspended: false }), false);
  assert.equal(isSuspended(null), false);
  assert.equal(isSuspended({ email: OWNER_EMAIL, suspended: true }), false, "the owner is never locked out");
});

test("a suspended account is refused with a clear code", () => {
  assert.throws(() => assertActive({ suspended: true }), (error) => {
    assert.equal(error.code, "ACCOUNT_SUSPENDED");
    assert.equal(error.message, SUSPENSION_MESSAGE);
    return true;
  });
  assert.doesNotThrow(() => assertActive({ suspended: false }));
});

test("suspension is enforced on every action that spends or creates", () => {
  const source = read("src/lib/server-fns.js");
  assert.ok(source.includes("assertActive(context.user)"), "imports and calls the guard");
  assert.ok(source.split("assertActive(context.user)").length - 1 >= 3, "project, upload and job paths");
  const commerce = read("src/lib/commerce-fns.js");
  assert.ok(commerce.includes("assertActive(context.user)"), "orders are refused too");
});

test("every owner function is behind the server-side owner gate", () => {
  for (const file of ["src/lib/support-fns.js", "src/lib/admin-customers-fns.js"]) {
    const source = read(file);
    const ownerFunctions = source
      .split("export const ")
      .slice(1)
      .filter((block) => block.includes("requireOwner"));
    assert.ok(ownerFunctions.length >= 2, `${file} gates its owner functions`);
    assert.ok(
      !/createServerFn\([^)]*\)\s*\.handler/.test(source),
      `${file} has no ungated function`,
    );
  }
  const support = read("src/lib/support-fns.js");
  assert.ok(support.includes(".middleware([requireUser, requireOwner])"), "owner queue and updates");
  assert.ok(support.includes("if (!owner && record.user_id !== context.user.id) return null"));
});

test("every owner route is guarded in beforeLoad", () => {
  for (const path of [
    "src/routes/_authed/customers.jsx",
    "src/routes/_authed/customers_.$customerId.jsx",
    "src/routes/_authed/support-queue.jsx",
  ]) {
    assert.ok(read(path).includes("beforeLoad: requireOwnerRoute"), `${path} is owner-only`);
  }
  const admin = read("src/lib/admin.js");
  assert.ok(admin.includes('"/customers"'));
  assert.ok(admin.includes('"/support-queue"'));
});

test("internal notes live in their own owner-only entity", () => {
  const note = read("base44/entities/SupportNote.jsonc");
  const ownerOnly = note.split('"email": "phil.samaraev@gmail.com"').length - 1;
  assert.equal(ownerOnly, 4, "read, create, update and delete are all owner-only");
  const support = read("src/lib/support-fns.js");
  assert.ok(support.includes("entities.SupportNote"), "notes are written and read there");
  assert.ok(!support.includes("internal_notes"), "no internal field is stored on the case");
});

test("a support case is readable by its author and the owner only", () => {
  const entity = read("base44/entities/SupportCase.jsonc");
  assert.ok(entity.includes('"created_by_id": "{{user.id}}"'), "the author can read their own case");
  assert.ok(entity.includes('"email": "phil.samaraev@gmail.com"'), "the owner can read all");
  const updateBlock = entity.slice(entity.indexOf('"update"'));
  assert.ok(!updateBlock.includes("created_by_id"), "a customer cannot change status or priority");
});

test("credit adjustments go through the ledger, never a balance write", () => {
  const actions = read("src/components/admin/CustomerActions.jsx");
  assert.ok(actions.includes("grantTokens"));
  assert.ok(!actions.includes("TokenAccount"), "no direct account write from the browser");
  const admin = read("src/lib/admin-fns.js");
  assert.ok(admin.includes("adjustCredits"), "the ledger performs the adjustment");
  assert.ok(admin.includes("idempotencyKey"), "a repeated grant is deduplicated");
});

test("privileged actions write an audit event with a reason", () => {
  const customers = read("src/lib/admin-customers-fns.js");
  assert.ok(customers.includes('action: data.suspended ? "customer.suspend" : "customer.restore"'));
  assert.ok(customers.includes("details: { reason: data.reason.trim()"));
  const support = read("src/lib/support-fns.js");
  assert.ok(support.includes('action: "support.update"'));
  assert.ok(support.includes("reason: data.reason ??"));
  assert.ok(customers.includes("if (isOwner(user)) throw new Error"), "the owner cannot be suspended");
  assert.ok(customers.includes("You cannot suspend your own account"));
});