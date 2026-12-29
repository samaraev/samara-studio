// Retention planner. Turns the delivery records into a list of what would expire and how much space
// that would free, without deleting anything. Pure, so the operator dashboard and its tests share
// exactly one rule with the customer-facing deadline.

import { retentionFor } from "../storage/retention.js";

// A delivery lives in the object store as `s3://bucket/key`. Only those can be acted on; a legacy
// Base44 private file has no key here and is reported, never guessed at.
export function objectKeyFromUri(uri) {
  if (!uri || typeof uri !== "string") return null;
  if (uri.startsWith("s3://")) {
    const rest = uri.slice(5);
    const slash = rest.indexOf("/");
    return slash === -1 ? null : rest.slice(slash + 1) || null;
  }
  if (uri.startsWith("renders/") || uri.startsWith("projects/")) return uri;
  return null;
}

export function planRetention({
  deliveries = [],
  now = Date.now(),
  undownloadedDays = 14,
  afterDownloadHours = 72,
  deletionEnabled = false,
} = {}) {
  const rows = [];
  let eligible = 0;
  let reclaimableBytes = 0;
  let blockedActive = 0;
  let unresolved = 0;

  for (const delivery of deliveries) {
    const {
      projectId,
      name,
      previewUri,
      jobStatus,
      deliveredAt,
      lastDownloadedAt,
      bytes = 0,
      customerEmail,
    } = delivery;

    const decision = retentionFor({
      previewUri,
      jobStatus,
      deliveredAt,
      lastDownloadedAt,
      now,
      undownloadedDays,
      afterDownloadHours,
    });

    const key = objectKeyFromUri(previewUri);
    const size = Math.max(0, Number(bytes) || 0);
    const expiring = decision.state === "expire";
    // Expired, but not something this dashboard can act on: report it, do not pretend.
    const actionable = expiring && Boolean(key);

    if (expiring && actionable) {
      eligible += 1;
      reclaimableBytes += size;
    }
    if (decision.reason === "active") blockedActive += 1;
    if (decision.reason === "unknown_delivery_time") unresolved += 1;

    rows.push({
      projectId,
      name,
      customerEmail: customerEmail ?? null,
      previewUri: previewUri ?? null,
      key,
      bytes: size,
      state: decision.state,
      reason: decision.reason,
      deleteAfter: decision.deleteAfter,
      lastDownloadedAt: lastDownloadedAt ?? null,
      jobStatus: jobStatus ?? null,
      actionable,
    });
  }

  rows.sort((a, b) => {
    if (a.actionable !== b.actionable) return a.actionable ? -1 : 1;
    return String(a.deleteAfter ?? "9999").localeCompare(String(b.deleteAfter ?? "9999"));
  });

  return {
    rows,
    summary: {
      scanned: deliveries.length,
      eligible,
      kept: deliveries.length - eligible,
      reclaimableBytes,
      blockedActive,
      unresolved,
      deletionEnabled: Boolean(deletionEnabled),
    },
  };
}