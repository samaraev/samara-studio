// Administrative authorization: who is an operator, and the proof that every administrative route
// and server function carries the gate. The role comes from the session on the server; nothing here
// trusts a URL, a payload or a hidden link.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ADMIN_ROUTES, OWNER_ENV, isOperator, parseOwners } from "../src/lib/admin.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

function exportBlock(source, name) {
  const start = source.indexOf(`export const ${name} =`);
  assert.notEqual(start, -1, `${name} exists`);
  const next = source.indexOf("export const ", start + 10);
  return source.slice(start, next === -1 ? undefined : next);
}

test("the platform admin role is required, and the allowlist only narrows it", () => {
  assert.equal(isOperator({ role: "admin", email: "owner@samara.studio" }), true);
  assert.equal(isOperator({ role: "user", email: "customer@example.com" }), false);
  assert.equal(isOperator(null), false);
  assert.equal(isOperator({ role: "user", email: "owner@samara.studio" }, { owners: ["owner@samara.studio"] }), false,
    "an allowlisted address without the admin role is still refused");
  assert.equal(isOperator({ role: "admin", email: "other@example.com" }, { owners: ["owner@samara.studio"] }), false,
    "with an allowlist configured, another admin is refused");
  assert.equal(isOperator({ role: "admin", email: "Owner@Samara.Studio" }, { owners: ["owner@samara.studio"] }), true,
    "the comparison is case-insensitive");
});

test("an empty or broken allowlist never locks the owner out", () => {
  assert.deepEqual(parseOwners(undefined), []);
  assert.deepEqual(parseOwners(""), []);
  assert.deepEqual(parseOwners("not-an-email"), []);
  assert.deepEqual(parseOwners(" A@X.com, b@y.com\nc@z.com "), ["a@x.com", "b@y.com", "c@z.com"]);
  assert.deepEqual(parseOwners(["a@x.com", "A@X.com"]), ["a@x.com"]);
  assert.equal(isOperator({ role: "admin", email: "owner@samara.studio" }, { owners: [] }), true);
  assert.equal(OWNER_ENV, "SAMARA_OWNER_EMAILS");
});

test("every administrative route is gated before it renders", () => {
  assert.deepEqual(ADMIN_ROUTES, [
    "/commerce",
    "/engine",
    "/engine-credentials",
    "/processing",
    "/storage",
    "/retention",
    "/insights",
    "/audit",
    "/report",
  ]);
  for (const route of ADMIN_ROUTES) {
    const file = `src/routes/_authed/${route.slice(1)}.jsx`;
    const source = read(file);
    assert.match(source, /import \{ requireOperatorRoute \} from "@\/lib\/adminGuard";/, `${file} imports the guard`);
    assert.match(source, /beforeLoad: requireOperatorRoute,/, `${file} refuses a non-operator before load`);
  }
});

test("customer pages are not gated as admin", () => {
  for (const file of ["index", "billing", "jobs", "create", "preferences", "projects.new"]) {
    const source = read(`src/routes/_authed/${file}.jsx`);
    assert.doesNotMatch(source, /requireOperatorRoute/, `${file} stays available to customers`);
  }
});

test("every administrative server function requires an operator", () => {
  const adminFns = read("src/lib/admin-fns.js");
  for (const name of [
    "getAdminCommerce",
    "savePlatformSettings",
    "savePricingPlan",
    "savePromoCode",
    "grantTokens",
    "settleTestOrder",
    "getInsights",
    "listAuditLog",
    "reconcileCredits",
    "refundJobCredits",
  ]) {
    assert.match(exportBlock(adminFns, name), /middleware\(\[requireUser, requireOperator\]\)/, `${name} is operator-only`);
  }
  assert.doesNotMatch(adminFns, /\.middleware\(\[requireUser\]\)/, "no admin function is left with a bare sign-in check");
});

test("engine, credentials, retention, storage and processing administration are operator-only", () => {
  const engine = read("src/lib/engine-fns.js");
  for (const name of ["getEngineOverview", "getAttemptDetail"]) {
    assert.match(exportBlock(engine, name), /middleware\(\[requireUser, operatorGate\]\)/, `${name} is operator-only`);
  }

  const credentials = read("src/lib/engine-credentials-fns.js");
  for (const name of [
    "getEngineCredentials",
    "generateEngineCredential",
    "verifyEngineCredential",
    "revokeEngineCredential",
  ]) {
    assert.match(exportBlock(credentials, name), /requireOperator/, `${name} is operator-only`);
  }

  const retention = read("src/lib/retention-fns.js");
  for (const name of ["getRetentionOverview", "recordRetentionRun"]) {
    assert.match(exportBlock(retention, name), /requireOperator/, `${name} is operator-only`);
  }

  const storage = read("src/lib/storage-fns.js");
  for (const name of ["getStorageOverview", "saveStorageSettings", "testStorageConnection", "sweepUploadSessions"]) {
    assert.match(exportBlock(storage, name), /requireOperator/, `${name} is operator-only`);
  }

  const processing = read("src/lib/server-fns.js");
  for (const name of [
    "getProcessingOverview",
    "setWorkerPaused",
    "retryJob",
    "saveWorkerConfig",
    "queueDiagnosticJob",
    "runTestWorkerStep",
  ]) {
    assert.match(exportBlock(processing, name), /requireOperator/, `${name} is operator-only`);
  }

  assert.match(read("src/lib/engine-recovery-fns.js"), /requireOperator/, "recovery is operator-only");
});

test("customer server functions are not operator-gated and stay scoped to the caller", () => {
  const commerce = read("src/lib/commerce-fns.js");
  for (const name of ["getBillingOverview", "createTokenOrder", "cancelOwnOrder", "applyReferralCode"]) {
    const block = exportBlock(commerce, name);
    assert.doesNotMatch(block, /requireOperator/, `${name} is a customer function`);
    assert.match(block, /middleware\(\[requireUser\]\)/, `${name} still requires a signed-in caller`);
  }
  assert.match(exportBlock(commerce, "cancelOwnOrder"), /order\.user_id !== context\.user\.id/,
    "a customer can only cancel their own order");

  const storage = read("src/lib/storage-fns.js");
  for (const name of ["createMediaUpload", "signMediaUrl"]) {
    assert.doesNotMatch(exportBlock(storage, name), /requireOperator/, `${name} is a customer function`);
  }
});

test("the operator gate reads the session and refuses with 403, not the browser", () => {
  const middleware = read("src/lib/admin-middleware.js");
  assert.match(middleware, /isOperator\(context\.user, \{ owners: configuredOwners\(\) \}\)/,
    "the decision is made from the server-side user");
  assert.match(middleware, /setResponseStatus\(403\)/, "a refusal is a 403");
  assert.doesNotMatch(middleware, /window\.|localStorage|searchParams/, "nothing client-side is consulted");
});

test("administrative entities are closed to customers at the data layer", () => {
  for (const entity of [
    "PricingPlan",
    "PlatformSettings",
    "Order",
    "TokenAccount",
    "TokenTransaction",
    "PromoCode",
    "PromoRedemption",
    "Referral",
    "AuditLog",
    "EngineCredential",
    "RetentionRun",
    "Worker",
    "WorkerLog",
    "ProcessingAttempt",
    "StorageSettings",
  ]) {
    const schema = read(`base44/entities/${entity}.jsonc`);
    assert.match(
      schema,
      /"read":\s*\{\s*"user_condition":\s*\{\s*"role":\s*"admin"/,
      `${entity} is not readable by a customer`,
    );
    assert.match(
      schema,
      /"update":\s*\{\s*"user_condition":\s*\{\s*"role":\s*"admin"/,
      `${entity} is not writable by a customer`,
    );
  }
});

test("customer-owned records stay owned by their customer", () => {
  for (const entity of ["Project", "RenderJob", "MediaAsset", "UploadSession", "ProjectVersion"]) {
    const schema = read(`base44/entities/${entity}.jsonc`);
    assert.match(schema, /created_by_id/, `${entity} is scoped to its creator`);
    assert.match(schema, /"role":\s*"admin"/, `${entity} still lets the operator in`);
  }
});

test("administrative navigation is hidden from a customer", () => {
  const shell = read("src/components/shell/AppShell.jsx");
  assert.match(shell, /isOperator\(user\)\s*\?/, "the admin links are conditional on the operator check");
  assert.match(shell, /nav\.commerce/, "the admin destinations are the ones being hidden");
});