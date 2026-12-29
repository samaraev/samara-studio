import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";

import {
  MIN_TOKEN_LENGTH,
  TOKEN_BITS,
  TOKEN_BYTES,
  TOKEN_PREFIX,
  activationPlan,
  assertAdmin,
  base64Url,
  credentialSummary,
  credentialView,
  generateEngineToken,
  isAdmin,
  isEngineTokenShape,
  nextPendingSupersede,
  revocationPlan,
  secureCompare,
  tokenHint,
} from "../src/lib/engine/credentials.js";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("tokens carry 256 bits and a recognisable prefix", () => {
  const token = generateEngineToken(randomBytes(TOKEN_BYTES));
  assert.equal(TOKEN_BITS, 256);
  assert.ok(token.startsWith(TOKEN_PREFIX));
  assert.equal(token.length, MIN_TOKEN_LENGTH);
  assert.equal(isEngineTokenShape(token), true);
});

test("a short random buffer is refused rather than padded", () => {
  assert.throws(() => generateEngineToken(randomBytes(16)), /at least 256 bits/);
  assert.throws(() => generateEngineToken(new Uint8Array(0)), /at least 256 bits/);
  assert.throws(() => generateEngineToken("not-bytes"), /at least 256 bits/);
});

test("generated tokens are unique and use the whole alphabet", () => {
  const tokens = new Set();
  for (let i = 0; i < 500; i += 1) tokens.add(generateEngineToken(randomBytes(TOKEN_BYTES)));
  assert.equal(tokens.size, 500);
  const body = [...tokens][0].slice(TOKEN_PREFIX.length);
  assert.equal(body.length, MIN_TOKEN_LENGTH - TOKEN_PREFIX.length);
  assert.match(body, /^[A-Za-z0-9_-]+$/);
});

test("base64url encoding matches a known vector", () => {
  assert.equal(base64Url(new Uint8Array([0, 0, 0])), "AAAA");
  assert.equal(base64Url(new Uint8Array([255, 255, 255])), "____");
  assert.equal(base64Url(new Uint8Array([251, 255])), "-_8");
});

test("the stored hint cannot be used as the credential", () => {
  const token = generateEngineToken(randomBytes(TOKEN_BYTES));
  const hint = tokenHint(token);
  assert.ok(hint.startsWith(TOKEN_PREFIX));
  assert.ok(hint.length < token.length);
  assert.notEqual(hint, token);
  assert.equal(hint.includes(token.slice(TOKEN_PREFIX.length)), false);
  assert.equal(tokenHint("not-a-token"), "");
  assert.equal(tokenHint(undefined), "");
});

test("constant-time comparison accepts only an exact match", () => {
  const token = generateEngineToken(randomBytes(TOKEN_BYTES));
  assert.equal(secureCompare(token, token), true);
  assert.equal(secureCompare(token, `${token}x`), false);
  assert.equal(secureCompare(token, token.slice(0, -1)), false);
  assert.equal(secureCompare(token, ""), false);
  assert.equal(secureCompare("", ""), false);
  assert.equal(secureCompare(token, undefined), false);
  assert.equal(secureCompare(token.toLowerCase(), token), false);
});

test("only an administrator passes the credential guard", () => {
  assert.equal(isAdmin({ role: "admin" }), true);
  assert.equal(assertAdmin({ role: "admin", email: "owner@example.com" }), true);

  for (const caller of [{ role: "user" }, { role: "" }, {}, null, undefined, "admin"]) {
    assert.equal(isAdmin(caller), false);
    assert.throws(() => assertAdmin(caller), /administrator/);
    try {
      assertAdmin(caller);
    } catch (error) {
      assert.equal(error.status, 403);
      assert.equal(error.code, "ADMIN_ONLY");
    }
  }
});

test("credential state is honest about configuration and records", () => {
  const none = credentialSummary([], { configured: false });
  assert.equal(none.state, "not_configured");
  assert.equal(none.active, null);
  assert.equal(none.canActivate, false);

  const unmanaged = credentialSummary([], { configured: true });
  assert.equal(unmanaged.state, "unmanaged");

  const pendingRecord = { id: "c1", status: "pending", hint: "smr_eng_abcd…wxyz", engine_id: "samara-win-01" };
  const pending = credentialSummary([pendingRecord], { configured: true, pinnedEngineId: "samara-win-01" });
  assert.equal(pending.state, "pending");
  assert.equal(pending.canActivate, true);
  assert.equal(pending.pinned, true);
  assert.equal(pending.engineId, "samara-win-01");

  const activeRecord = { id: "c2", status: "active", hint: "smr_eng_aaaa…bbbb", activated_at: "2026-12-29T10:00:00Z" };
  const active = credentialSummary([activeRecord], { configured: true });
  assert.equal(active.state, "active");
  assert.equal(active.active.id, "c2");
  assert.equal(active.lastActivatedAt, "2026-12-29T10:00:00Z");
  assert.equal(active.rotations, 0);

  const inactive = credentialSummary([activeRecord], { configured: false });
  assert.equal(inactive.state, "inactive");

  const revokedOnly = credentialSummary(
    [{ id: "c3", status: "revoked", revoked_at: "2026-12-29T11:00:00Z" }],
    { configured: true },
  );
  assert.equal(revokedOnly.state, "unmanaged");
  assert.equal(revokedOnly.revokedWhileConfigured, true);
});

test("rotation counts activations and never loses history", () => {
  const summary = credentialSummary(
    [
      { id: "c3", status: "active", activated_at: "2026-12-29T12:00:00Z" },
      { id: "c2", status: "superseded", activated_at: "2026-12-28T12:00:00Z" },
      { id: "c1", status: "superseded", activated_at: "2026-12-27T12:00:00Z" },
    ],
    { configured: true },
  );
  assert.equal(summary.rotations, 2);
  assert.equal(summary.active.id, "c3");
});

test("activation supersedes the previous active credential and refuses dead ones", () => {
  const records = [
    { id: "old", status: "active" },
    { id: "new", status: "pending" },
  ];
  const plan = activationPlan(records, "new");
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.supersede, ["old"]);

  assert.equal(activationPlan(records, "old").reason, "already_active");
  assert.equal(activationPlan([{ id: "x", status: "revoked" }], "x").reason, "credential_revoked");
  assert.equal(activationPlan([{ id: "x", status: "superseded" }], "x").reason, "credential_superseded");
  assert.equal(activationPlan(records, "missing").reason, "unknown_credential");
});

test("revocation is allowed once and only for a live credential", () => {
  assert.equal(revocationPlan([{ id: "a", status: "active" }], "a").ok, true);
  assert.equal(revocationPlan([{ id: "a", status: "pending" }], "a").ok, true);
  assert.equal(revocationPlan([{ id: "a", status: "revoked" }], "a").reason, "already_revoked");
  assert.equal(revocationPlan([], "a").reason, "unknown_credential");
});

test("generating replaces a waiting token, never the working one", () => {
  const ids = nextPendingSupersede([
    { id: "pending-1", status: "pending" },
    { id: "active-1", status: "active" },
    { id: "revoked-1", status: "revoked" },
  ]);
  assert.deepEqual(ids, ["pending-1"]);
});

test("the public view of a credential carries no secret", () => {
  const view = credentialView({
    id: "c1",
    hint: "smr_eng_abcd…wxyz",
    status: "active",
    engine_id: "samara-win-01",
    created_date: "2026-12-29T09:00:00Z",
    activated_at: "2026-12-29T09:05:00Z",
    token: "should never be exposed",
    fingerprint: "should never be exposed",
  });
  assert.equal("token" in view, false);
  assert.equal("fingerprint" in view, false);
  assert.equal(view.hint, "smr_eng_abcd…wxyz");
  assert.equal(view.status, "active");
  assert.equal(view.engine_id, "samara-win-01");
  assert.equal(credentialView(null), null);
});

test("every credential operation requires a signed-in administrator", () => {
  const fns = source("src/lib/engine-credentials-fns.js");
  const exports = fns.match(/export const \w+ = createServerFn/g) ?? [];
  const guards = fns.match(/\.middleware\(\[requireUser\]\)/g) ?? [];
  const adminChecks = fns.match(/assertAdmin\(context\.user\)/g) ?? [];

  assert.equal(exports.length, 4);
  assert.equal(guards.length, exports.length);
  assert.equal(adminChecks.length, exports.length);
  assert.equal(/console\.(log|info|warn|error)/.test(fns), false);
});

test("the credential record cannot hold a token", () => {
  const schema = JSON.parse(source("base44/entities/EngineCredential.jsonc"));
  const fields = Object.keys(schema.properties);
  assert.equal(fields.includes("token"), false);
  assert.equal(fields.includes("secret"), false);
  assert.equal(fields.includes("fingerprint"), false);
  assert.equal(schema.rls.read.user_condition.role, "admin");
  assert.equal(schema.rls.create.user_condition.role, "admin");
  assert.equal(schema.rls.update.user_condition.role, "admin");
  assert.equal(schema.rls.delete.user_condition.role, "admin");
});

test("the server secret module never returns a value to a caller", () => {
  const server = source("src/lib/engine/credentials.server.js");
  assert.equal(/console\./.test(server), false);
  assert.equal(/return\s+readSecret\(/.test(server), false);
  assert.match(server, /crypto\.getRandomValues/);
  assert.match(server, /readSecret\("ENGINE_TOKEN"\)/);
  assert.match(server, /readSecret\("ENGINE_ID"\)/);
});

test("engine authentication is untouched and independent of credential management", () => {
  const engine = source("src/routes/api/public-routes/engine.js");
  assert.match(engine, /x-engine-token/);
  assert.match(engine, /ENGINE_TOKEN/);
  assert.match(engine, /ENGINE_ID/);
  assert.equal(/credentials/.test(engine), false);
});

test("worker API v5 is untouched", () => {
  const worker = source("src/routes/api/public-routes/worker.js");
  assert.match(worker, /x-worker-token/);
  assert.match(worker, /WORKER_TOKEN/);
  assert.match(worker, /action/);
  assert.equal(/credentials/.test(worker), false);
});