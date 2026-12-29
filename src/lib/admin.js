// Who is the Samara Studio owner. One rule, in one place, used by the UI, the route guards and every
// server function.
//
// The identity is the email on the authenticated session, read server-side from the platform's user
// record. It is trimmed and lowercased before comparison, so casing and stray whitespace cannot
// change the answer. Nothing here trusts a browser, a payload, a URL or a role: holding the platform
// admin role grants nothing, and there is no allowlist, environment variable or fallback that widens
// access. An account without this email is a customer, always.

export const OWNER_EMAIL = "phil.samaraev@gmail.com";

export function normalizeEmail(value) {
  return String(value ?? "").trim().toLowerCase();
}

export function isOwnerEmail(email) {
  const normalized = normalizeEmail(email);
  return normalized.length > 0 && normalized === OWNER_EMAIL;
}

// The platform records verification as `is_verified` on the user. Where a record does not carry the
// flag at all, the check falls back to the email alone rather than refusing the owner.
const VERIFICATION_FLAGS = ["is_verified", "email_verified", "emailVerified"];

export function verificationState(user) {
  for (const flag of VERIFICATION_FLAGS) {
    if (typeof user?.[flag] === "boolean") return user[flag];
  }
  return null;
}

export function isOwner(user) {
  if (!user || typeof user !== "object") return false;
  if (verificationState(user) === false) return false;
  return isOwnerEmail(user.email);
}

export function forbidden() {
  return Object.assign(new Error("Only the workspace owner can do this."), {
    status: 403,
    code: "FORBIDDEN",
  });
}

// Admin surfaces, in one place so a route and its tests cannot drift apart.
export const ADMIN_ROUTES = [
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
];