// Exclusive owner authorization.
//
// phil.samaraev@gmail.com is the only account that may see or use Samara Studio administration. The
// identity is the email on the authenticated session, read on the server. The platform admin role
// grants nothing, and there is no allowlist or environment fallback. Every check in the app goes
// through src/lib/admin.js, and this file proves the rule and that every administrative path uses it.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  ADMIN_ROUTES,
  OWNER_EMAIL,
  isOwner,
  isOwnerEmail,
  normalizeEmail,
  verificationState,
} from "../src/lib/admin.js";

const OWNER = "phil.samaraev@gmail.com";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

function exportBlock(source, name) {
  const start = source.indexOf(`export const ${name} =`);
  assert.notEqual(start, -1, `${name} exists`);
  const next = source.indexOf("export const ", start + 10);
  return source.slice(start, next === -1 ? undefined : next);
}

test("the configured owner is exactly one address", () => {
  assert.equal(OWNER_EMAIL, OWNER);
  assert.equal(normalizeEmail("  Phil.Samaraev@GMAIL.com "), OWNER);
  assert.equal(isOwnerEmail("phil.samaraev@gmail.com"), true);
  assert.equal(isOwnerEmail("  PHIL.SAMARAEV@GMAIL.COM  "), true);
  assert.equal(isOwnerEmail(""), false);
  assert.equal(isOwnerEmail(undefined), false);
});

test("only the owner email is authorized", () => {
  assert.equal(isOwner({ email: OWNER, role: "admin" }), true);
  assert.equal(isOwner({ email: "Phil.Samaraev@Gmail.com", role: "admin" }), true, "casing is normalized");
  assert.equal(isOwner({ email: "  phil.samaraev@gmail.com  ", role: "admin" }), true, "whitespace is trimmed");
  assert.equal(isOwner({ email: OWNER, role: "user" }), true, "the role is not what decides");

  // A second platform administrator is a customer here.
  assert.equal(isOwner({ email: "second.admin@example.com", role: "admin" }), false);
  // Near-misses are refused: no prefix, suffix or plus-addressing.
  assert.equal(isOwner({ email: "phil.samaraev@gmail.com.evil.com", role: "admin" }), false);
  assert.equal(isOwner({ email: "phil.samaraev+alt@gmail.com", role: "admin" }), false);
  assert.equal(isOwner({ email: "phil.samaraev@gmail.co", role: "admin" }), false);
  assert.equal(isOwner({ email: "notphil.samaraev@gmail.com", role: "admin" }), false);
});

test("a missing session or a missing email is refused", () => {
  for (const caller of [null, undefined, {}, { role: "admin" }, { email: "" }, { email: "   " }, "admin", 0]) {
    assert.equal(isOwner(caller), false, `${JSON.stringify(caller)} is refused`);
  }
});

test("an unverified owner address is refused where verification is exposed", () => {
  assert.equal(verificationState({ is_verified: true }), true);
  assert.equal(verificationState({ is_verified: false }), false);
  assert.equal(verificationState({ email_verified: false }), false);
  assert.equal(verificationState({}), null);

  assert.equal(isOwner({ email: OWNER, is_verified: false }), false, "an unverified address cannot be the owner");
  assert.equal(isOwner({ email: OWNER, is_verified: true }), true);
  assert.equal(isOwner({ email: OWNER }), true, "no status exposed by the provider: the email alone decides");
});

test("there is no allowlist, environment variable or role fallback", () => {
  const admin = read("src/lib/admin.js");
  assert.doesNotMatch(admin, /OWNER_ENV|parseOwners|secrets/, "no environment allowlist exists");
  assert.doesNotMatch(admin, /role\s*[!=]==?\s*"admin"/, "the platform role is never consulted");
  assert.match(admin, /export function isOwner\(/, "one centralized check");

  const middleware = read("src/lib/admin-middleware.js");
  assert.match(middleware, /isOwner\(context\.user\)/, "the gate uses the session user");
  assert.doesNotMatch(middleware, /secrets|parseOwners/, "the gate reads no configuration that could widen access");
});

test("no role-based administrative check survives anywhere in the app", () => {
  const files = [
    "src/lib/admin.js",
    "src/lib/admin-fns.js",
    "src/lib/storage-fns.js",
    "src/lib/retention-fns.js",
    "src/lib/engine-fns.js",
    "src/lib/engine-recovery-fns.js",
    "src/lib/engine-credentials-fns.js",
    "src/lib/engine/credentials.js",
    "src/lib/server-fns.js",
    "src/routes/_authed/audit.jsx",
    "src/components/shell/AppShell.jsx",
  ];
  for (const file of files) {
    const source = read(file);
    assert.doesNotMatch(source, /\.role\s*[!=]==?\s*"admin"/, `${file} does not gate on the platform role`);
  }
});

test("every administrative route is gated before it renders", () => {
  assert.deepEqual(ADMIN_ROUTES, [
    "/commerce",
    "/customers",
    "/support-queue",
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
    assert.match(source, /import \{ requireOwnerRoute \} from "@\/lib\/adminGuard";/, `${file} imports the guard`);
    assert.match(source, /beforeLoad: requireOwnerRoute,/, `${file} refuses a non-owner before load`);
  }
});

test("customer pages are not gated as owner", () => {
  for (const file of ["dashboard", "billing", "jobs", "create", "preferences", "projects.new"]) {
    const source = read(`src/routes/_authed/${file}.jsx`);
    assert.doesNotMatch(source, /requireOwnerRoute/, `${file} stays available to customers`);
  }
});

test("every administrative server function requires the owner", () => {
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
    assert.match(exportBlock(adminFns, name), /middleware\(\[requireUser, requireOwner\]\)/, `${name} is owner-only`);
  }
  assert.doesNotMatch(adminFns, /\.middleware\(\[requireUser\]\)/, "no admin function is left with a bare sign-in check");
});

test("engine, credentials, retention, storage and processing administration are owner-only", () => {
  const engine = read("src/lib/engine-fns.js");
  for (const name of ["getEngineOverview", "getAttemptDetail"]) {
    assert.match(exportBlock(engine, name), /middleware\(\[requireUser, operatorGate\]\)/, `${name} is owner-only`);
  }

  const credentials = read("src/lib/engine-credentials-fns.js");
  for (const name of [
    "getEngineCredentials",
    "generateEngineCredential",
    "verifyEngineCredential",
    "revokeEngineCredential",
  ]) {
    assert.match(exportBlock(credentials, name), /requireOwner/, `${name} is owner-only`);
  }

  const retention = read("src/lib/retention-fns.js");
  for (const name of ["getRetentionOverview", "recordRetentionRun"]) {
    assert.match(exportBlock(retention, name), /requireOwner/, `${name} is owner-only`);
  }

  const storage = read("src/lib/storage-fns.js");
  for (const name of ["getStorageOverview", "saveStorageSettings", "testStorageConnection", "sweepUploadSessions"]) {
    assert.match(exportBlock(storage, name), /requireOwner/, `${name} is owner-only`);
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
    assert.match(exportBlock(processing, name), /requireOwner/, `${name} is owner-only`);
  }

  assert.match(read("src/lib/engine-recovery-fns.js"), /requireOwner/, "recovery is owner-only");
});

test("customer server functions are not owner-gated and stay scoped to the caller", () => {
  const commerce = read("src/lib/commerce-fns.js");
  for (const name of ["getBillingOverview", "createTokenOrder", "cancelOwnOrder", "applyReferralCode"]) {
    const block = exportBlock(commerce, name);
    assert.doesNotMatch(block, /requireOwner/, `${name} is a customer function`);
    assert.match(block, /middleware\(\[requireUser\]\)/, `${name} still requires a signed-in caller`);
  }
  assert.match(exportBlock(commerce, "cancelOwnOrder"), /order\.user_id !== context\.user\.id/,
    "a customer can only cancel their own order");

  const storage = read("src/lib/storage-fns.js");
  for (const name of ["createMediaUpload", "signMediaUrl"]) {
    assert.doesNotMatch(exportBlock(storage, name), /requireOwner/, `${name} is a customer function`);
  }
});

test("the owner gate reads the session and refuses with 403, not the browser", () => {
  const middleware = read("src/lib/admin-middleware.js");
  assert.match(middleware, /if \(!isOwner\(context\.user\)\)/, "the decision is made from the server-side user");
  assert.match(middleware, /setResponseStatus\(403\)/, "a refusal is a 403");
  assert.doesNotMatch(middleware, /window\.|localStorage|searchParams|data\./, "nothing from the request is consulted");
});

test("administrative entities are readable and writable only by the owner", () => {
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
      /"read":\s*\{\s*"user_condition":\s*\{\s*"email":\s*"phil\.samaraev@gmail\.com"/,
      `${entity} is not readable by a customer`,
    );
    assert.match(
      schema,
      /"update":\s*\{\s*"user_condition":\s*\{\s*"email":\s*"phil\.samaraev@gmail\.com"/,
      `${entity} is not writable by a customer`,
    );
    assert.doesNotMatch(schema, /"role":\s*"admin"/, `${entity} grants nothing to a platform admin role`);
  }
});

test("customer records stay owned by their customer and reachable by the owner only", () => {
  for (const entity of ["Project", "RenderJob", "MediaAsset", "UploadSession", "ProjectVersion"]) {
    const schema = read(`base44/entities/${entity}.jsonc`);
    assert.match(schema, /created_by_id/, `${entity} is scoped to its creator`);
    assert.match(schema, /"email":\s*"phil\.samaraev@gmail\.com"/, `${entity} still lets the owner in`);
    assert.doesNotMatch(schema, /"role":\s*"admin"/, `${entity} grants nothing to a platform admin role`);
  }
});

test("administrative navigation is rendered for the owner only", () => {
  const shell = read("src/components/shell/AppShell.jsx");
  assert.match(shell, /isOwner\(user\)\s*\?/, "the admin links are conditional on the owner check");
  assert.match(shell, /nav\.commerce/, "the admin destinations are the ones being hidden");
  assert.match(shell, /nav\.engineCredentials/, "engine credentials are hidden too");
  assert.match(shell, /nav\.audit/, "audit logs are hidden too");
});