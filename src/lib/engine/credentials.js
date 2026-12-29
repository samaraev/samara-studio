// Engine credential rules. Pure and synchronous, so the whole state machine can be tested without a
// server runtime. This module never holds a secret: it derives a hint, a status and booleans, and
// compares values in constant time. The token itself only ever exists in the caller's memory.

export const TOKEN_PREFIX = "smr_eng_";
// 32 random bytes = 256 bits, well above the 128-bit floor for a machine credential.
export const TOKEN_BYTES = 32;
export const TOKEN_BITS = TOKEN_BYTES * 8;
// base64url of 32 bytes is 43 characters, so a well-formed token is 53 characters long.
export const TOKEN_BODY_LENGTH = 43;
export const MIN_TOKEN_LENGTH = TOKEN_PREFIX.length + TOKEN_BODY_LENGTH;
export const CREDENTIAL_STATUSES = ["pending", "active", "superseded", "revoked"];

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function base64Url(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new Error("base64Url expects a Uint8Array");
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];
    out += ALPHABET[b0 >> 2];
    out += ALPHABET[((b0 & 3) << 4) | ((b1 ?? 0) >> 4)];
    if (b1 === undefined) break;
    out += ALPHABET[((b1 & 15) << 2) | ((b2 ?? 0) >> 6)];
    if (b2 === undefined) break;
    out += ALPHABET[b2 & 63];
  }
  return out;
}

// The only place a token is assembled. The caller must supply real random bytes; a short buffer is
// refused rather than padded, so a weak source can never silently produce a weak credential.
export function generateEngineToken(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < TOKEN_BYTES) {
    throw new Error(`engine token requires at least ${TOKEN_BITS} bits of randomness`);
  }
  return `${TOKEN_PREFIX}${base64Url(bytes)}`;
}

export function isEngineTokenShape(token) {
  if (typeof token !== "string" || !token.startsWith(TOKEN_PREFIX)) return false;
  const body = token.slice(TOKEN_PREFIX.length);
  return body.length >= TOKEN_BODY_LENGTH && /^[A-Za-z0-9_-]+$/.test(body);
}

// What may be stored and displayed: enough to recognise which token is in use, never enough to use it.
export function tokenHint(token) {
  if (!isEngineTokenShape(token)) return "";
  const body = token.slice(TOKEN_PREFIX.length);
  return `${TOKEN_PREFIX}${body.slice(0, 4)}…${body.slice(-4)}`;
}

// Constant time in the compared content. Length still leaks, which is not sensitive for a
// fixed-length token.
export function secureCompare(left, right) {
  const a = typeof left === "string" ? left : "";
  const b = typeof right === "string" ? right : "";
  if (!a.length || !b.length) return false;
  let diff = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i += 1) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export function isAdmin(user) {
  return Boolean(user) && typeof user === "object" && user.role === "admin";
}

// Every credential operation runs through this. A signed-in customer, an operator without the admin
// role and an anonymous caller are all refused with the same message.
export function assertAdmin(user) {
  if (!isAdmin(user)) {
    throw Object.assign(new Error("Only the workspace administrator can manage engine credentials."), {
      status: 403,
      code: "ADMIN_ONLY",
    });
  }
  return true;
}

// A record as the administrator may see it. There is no token field to leak, by construction.
export function credentialView(record) {
  if (!record) return null;
  return {
    id: record.id,
    hint: record.hint ?? "",
    status: record.status ?? "pending",
    engine_id: record.engine_id ?? "",
    created_by_email: record.created_by_email ?? "",
    created_at: record.created_date ?? null,
    activated_at: record.activated_at ?? null,
    superseded_at: record.superseded_at ?? null,
    revoked_at: record.revoked_at ?? null,
    revoked_reason: record.revoked_reason ?? "",
    note: record.note ?? "",
  };
}

// Every state the screen may show. "revoked" means the credential cannot authenticate any more,
// which is only true once the Base44 secret stops holding it.
export const CREDENTIAL_STATES = [
  "not_configured",
  "pending",
  "active",
  "rotation_pending",
  "revocation_pending",
  "revoked",
  "configuration_mismatch",
];

function latestBy(records, field) {
  return (
    [...records].sort((left, right) =>
      String(right[field] ?? right.created_date ?? "").localeCompare(String(left[field] ?? left.created_date ?? "")),
    )[0] ?? null
  );
}

// The state of the credential system as a whole. It answers one question honestly: can the engine
// authenticate with what Base44 holds right now?
//   not_configured         no secret and no live credential
//   pending                a token was generated and is not active yet
//   active                 a secret is configured and an active credential is recorded
//   rotation_pending       a replacement waits while the current credential still works
//   revocation_pending     revocation is recorded but Base44 still holds the secret
//   revoked                revocation is recorded and the secret is gone, so the token is dead
//   configuration_mismatch a secret is configured but cannot be tied to an active credential
export function credentialSummary(records, options = {}) {
  const list = (Array.isArray(records) ? records : []).filter(Boolean);
  const configured = options.configured === true;
  const pinnedEngineId = String(options.pinnedEngineId ?? "").trim();
  const active = list.find((record) => record.status === "active") ?? null;
  const pending = list.find((record) => record.status === "pending") ?? null;
  const revoked = latestBy(
    list.filter((record) => record.status === "revoked"),
    "revoked_at",
  );
  const activated = list
    .map((record) => record.activated_at)
    .filter(Boolean)
    .sort()
    .reverse();
  const pinnedMismatch = Boolean(pinnedEngineId && active?.engine_id && active.engine_id !== pinnedEngineId);

  let state;
  if (!configured) {
    if (!active && !pending && revoked) state = "revoked";
    else if (active) state = "configuration_mismatch";
    else state = "not_configured";
  } else if (pending && active) {
    state = "rotation_pending";
  } else if (pending) {
    state = "pending";
  } else if (!active) {
    state = revoked ? "revocation_pending" : "configuration_mismatch";
  } else if (pinnedMismatch) {
    state = "configuration_mismatch";
  } else {
    state = "active";
  }

  return {
    state,
    configured,
    pinned: Boolean(pinnedEngineId),
    pinnedEngineId,
    pinnedMismatch,
    engineId: pinnedEngineId || active?.engine_id || pending?.engine_id || "",
    active: credentialView(active),
    pending: credentialView(pending),
    revokedCount: list.filter((record) => record.status === "revoked").length,
    lastActivatedAt: activated[0] ?? null,
    rotations: Math.max(0, activated.length - 1),
    canActivate: Boolean(pending) && configured,
    // Kept for callers that only need the fact, independent of which state won.
    revokedWhileConfigured: configured && Boolean(revoked),
  };
}

export function nextPendingSupersede(records) {
  return (Array.isArray(records) ? records : [])
    .filter((record) => record && record.status === "pending")
    .map((record) => record.id);
}

// What activating one credential does to the others: the new one becomes active, the previous active
// one is superseded. Nothing is ever deleted, so the history stays readable.
export function activationPlan(records, credentialId) {
  const list = (Array.isArray(records) ? records : []).filter(Boolean);
  const target = list.find((record) => record.id === credentialId) ?? null;
  if (!target) return { ok: false, reason: "unknown_credential", supersede: [] };
  if (target.status === "revoked") return { ok: false, reason: "credential_revoked", supersede: [] };
  if (target.status === "superseded") return { ok: false, reason: "credential_superseded", supersede: [] };
  if (target.status === "active") return { ok: false, reason: "already_active", supersede: [] };
  return {
    ok: true,
    reason: "",
    supersede: list.filter((record) => record.status === "active" && record.id !== credentialId).map((record) => record.id),
  };
}

export function revocationPlan(records, credentialId) {
  const list = (Array.isArray(records) ? records : []).filter(Boolean);
  const target = list.find((record) => record.id === credentialId) ?? null;
  if (!target) return { ok: false, reason: "unknown_credential" };
  if (target.status === "revoked") return { ok: false, reason: "already_revoked" };
  return { ok: true, reason: "" };
}