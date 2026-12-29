// Who may operate Samara Studio. Pure, so the same rule can be tested and read on both sides.
//
// The trusted identity is the platform role on the account (`admin`), read from the session by the
// server on every call. Nothing here trusts the browser, a URL, a payload or a hidden link.
//
// An optional owner allowlist narrows that further: when SAMARA_OWNER_EMAILS is configured on the
// server, an admin whose address is not on the list is refused. Unset, every platform admin keeps
// access, which is what stops a misconfiguration from locking the owner out of their own studio.

export const OWNER_ENV = "SAMARA_OWNER_EMAILS";

// "a@x.com, b@y.com" or ["a@x.com"] -> ["a@x.com", "b@y.com"]. Junk is dropped rather than trusted.
export function parseOwners(value) {
  const raw = Array.isArray(value) ? value : String(value ?? "").split(/[,;\s]+/);
  const emails = raw
    .map((entry) => String(entry ?? "").trim().toLowerCase())
    .filter((entry) => entry.includes("@") && entry.length <= 200);
  return [...new Set(emails)].slice(0, 20);
}

// Admin requires the platform role. The allowlist, when present, is an additional requirement,
// never a replacement: an allowlisted address without the admin role is still refused.
export function isOperator(user, { owners = [] } = {}) {
  if (!user || user.role !== "admin") return false;
  const list = parseOwners(owners);
  if (!list.length) return true;
  const email = String(user.email ?? "").trim().toLowerCase();
  return Boolean(email) && list.includes(email);
}

export function forbidden() {
  return Object.assign(new Error("Only the workspace operator can do this."), {
    status: 403,
    code: "FORBIDDEN",
  });
}

// Admin surfaces, in one place so a route and its tests cannot drift apart.
export const ADMIN_ROUTES = [
  "/commerce",
  "/engine",
  "/engine-credentials",
  "/processing",
  "/storage",
  "/retention",
  "/insights",
  "/audit",
  "/report",
];