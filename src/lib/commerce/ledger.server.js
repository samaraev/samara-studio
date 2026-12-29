// Server-side credit ledger. The only place a balance or a hold ever moves.
//
// Two kinds of row:
//   balance rows  - purchase, spend, refund, admin_credit, admin_debit, promo_bonus, ...
//   hold rows     - reserve, release (no balance movement, only the reserved amount changes)
//
// Every row carries the resulting balance, the reserved amount and the available amount, plus an
// idempotency key, so a retried request can never move credits twice. These entities are admin-only
// at the database level: customers reach their own account through commerce-fns.js.

import { balanceAfter, canAfford, idempotencyKey } from "@/lib/commerce/ledger";
import {
  chargedCredits,
  holdKey,
  netHeld,
  planAdjustment,
  planHold,
  planRefund,
  planRelease,
  planSettle,
  refundedCredits,
  releaseKey,
  refundKey,
  settleKey,
} from "@/lib/commerce/credits";
import { DEFAULT_COST_MODEL, readCostModel } from "@/lib/commerce/cost-model";

export { canAfford, netHeld, chargedCredits, refundedCredits, holdKey, settleKey, releaseKey, refundKey };

export const DEFAULT_SETTINGS = {
  currency: "EUR",
  tokens_per_video: 1,
  enforce_token_balance: false,
  cost_model: DEFAULT_COST_MODEL,
  // A completed job is not proof of a delivered file: settlement needs the output evidence the
  // engine declared and storage confirmed. `job_status` is the legacy escape hatch, never the default.
  output_verification: "required",
  refund_failed_jobs: true,
  refund_cancelled_jobs: true,
  allow_negative_balance: false,
  referral_reward_tokens: 5,
  referral_qualifying_tokens: 5,
  new_customer_bonus_tokens: 0,
  undownloaded_days: 14,
  after_download_hours: 72,
  deletion_enabled: false,
};

function asItems(page) {
  return Array.isArray(page) ? page : page?.items ?? [];
}

export async function readSettings(service) {
  const record = asItems(await service.entities.PlatformSettings.list({ limit: 1 }))[0];
  const merged = { ...DEFAULT_SETTINGS, ...(record ?? {}) };
  merged.cost_model = readCostModel(merged);
  return merged;
}

export async function saveSettingsRecord(service, patch) {
  const record = asItems(await service.entities.PlatformSettings.list({ limit: 1 }))[0];
  if (record) return service.entities.PlatformSettings.update(record.id, patch);
  return service.entities.PlatformSettings.create({ ...DEFAULT_SETTINGS, ...patch });
}

export async function audit(service, entry) {
  try {
    return await service.entities.AuditLog.create({ result: "ok", ...entry });
  } catch {
    return null;
  }
}

export function referralCodeFor(userId) {
  const tail = String(userId ?? "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(-6)
    .toUpperCase();
  return `SAMARA-${tail || "STUDIO"}`;
}

export async function accountFor(service, userId, { email, currency } = {}) {
  if (!userId) throw new Error("A signed-in customer is required.");
  const found = asItems(await service.entities.TokenAccount.filter({ user_id: userId }, { limit: 1 }))[0];
  if (found) return found;

  const settings = await readSettings(service);
  return service.entities.TokenAccount.create({
    user_id: userId,
    email: email ?? "",
    balance: 0,
    reserved: 0,
    lifetime_purchased: 0,
    lifetime_spent: 0,
    lifetime_refunded: 0,
    currency: currency || settings.currency,
    referral_code: referralCodeFor(userId),
  });
}

async function existingByKey(service, key) {
  if (!key) return null;
  const row = asItems(await service.entities.TokenTransaction.filter({ idempotency_key: key }, { limit: 1 }))[0];
  return row ?? null;
}

async function writeEntry({
  service,
  userId,
  kind,
  tokens = 0,
  reservedDelta = 0,
  next,
  note,
  refType,
  refId,
  key,
  actorEmail,
  lifetime,
}) {
  const account = await accountFor(service, userId);
  const updated = await service.entities.TokenAccount.update(account.id, {
    balance: next.balance,
    reserved: next.reserved,
    lifetime_purchased: lifetime?.purchased ?? account.lifetime_purchased ?? 0,
    lifetime_spent: lifetime?.spent ?? account.lifetime_spent ?? 0,
    lifetime_refunded: lifetime?.refunded ?? account.lifetime_refunded ?? 0,
  });

  const transaction = await service.entities.TokenTransaction.create({
    user_id: userId,
    kind,
    tokens,
    reserved_delta: reservedDelta,
    balance_after: next.balance,
    reserved_after: next.reserved,
    available_after: Math.max(0, next.balance - next.reserved),
    note: note ?? "",
    ref_type: refType ?? "",
    ref_id: refId ?? "",
    idempotency_key: key ?? idempotencyKey(kind, userId, Date.now()),
    status: "posted",
    actor_email: actorEmail ?? "",
  });

  return { ok: true, transaction, account: updated };
}

// Balance-only movement, kept for purchases, bonuses, spends and operator credits.
export async function postTransaction({
  service,
  userId,
  kind,
  tokens,
  note,
  refType,
  refId,
  idempotencyKey: key,
  actorEmail,
}) {
  if (!userId) throw new Error("A customer is required.");

  const existing = await existingByKey(service, key);
  if (existing) {
    return { ok: true, duplicate: true, transaction: existing, account: await accountFor(service, userId) };
  }

  const account = await accountFor(service, userId);
  const next = balanceAfter(account.balance ?? 0, kind, tokens);
  if (!next.ok) return { ok: false, reason: next.reason, balance: account.balance ?? 0 };

  const isPurchase = kind === "purchase" || kind === "refund";
  return writeEntry({
    service,
    userId,
    kind,
    tokens: next.delta,
    reservedDelta: 0,
    next: {
      balance: next.balance,
      reserved: Math.min(Number(account.reserved ?? 0), next.balance),
    },
    note,
    refType,
    refId,
    key,
    actorEmail,
    lifetime: {
      purchased: isPurchase
        ? Number(account.lifetime_purchased ?? 0) + Math.abs(Number(tokens))
        : account.lifetime_purchased ?? 0,
      spent:
        kind === "spend"
          ? Number(account.lifetime_spent ?? 0) + Math.abs(Number(tokens))
          : account.lifetime_spent ?? 0,
      refunded: account.lifetime_refunded ?? 0,
    },
  });
}

// Hold credits for a job that is about to run. Nothing leaves the balance here.
export async function placeHold({ service, userId, credits, refType = "job", refId, note, actorEmail }) {
  if (!userId) throw new Error("A customer is required.");
  const key = holdKey(refId);
  const existing = await existingByKey(service, key);
  if (existing) return { ok: true, duplicate: true, transaction: existing };

  const account = await accountFor(service, userId);
  const planned = planHold(account, credits);
  if (!planned.ok) {
    return { ok: false, reason: planned.reason, available: planned.available, shortfall: planned.shortfall ?? 0 };
  }

  return writeEntry({
    service,
    userId,
    kind: "reserve",
    tokens: 0,
    reservedDelta: planned.amount,
    next: planned,
    note: note ?? "Credits held while the video is processed",
    refType,
    refId,
    key,
    actorEmail,
  });
}

// The billing event: the hold is consumed and the credits leave the balance.
export async function settleHold({ service, userId, credits, refType = "job", refId, note }) {
  if (!userId) throw new Error("A customer is required.");
  const key = settleKey(refId);
  const existing = await existingByKey(service, key);
  if (existing) return { ok: true, duplicate: true, transaction: existing };

  const account = await accountFor(service, userId);
  const planned = planSettle(account, credits);
  if (!planned.ok) return { ok: false, reason: planned.reason };

  return writeEntry({
    service,
    userId,
    kind: "spend",
    tokens: -planned.amount,
    reservedDelta: -planned.amount,
    next: planned,
    note: note ?? "Finished video",
    refType,
    refId,
    key,
    lifetime: {
      purchased: account.lifetime_purchased ?? 0,
      spent: Number(account.lifetime_spent ?? 0) + planned.amount,
      refunded: account.lifetime_refunded ?? 0,
    },
  });
}

// Failure or cancellation: the hold is returned and the balance was never touched.
export async function releaseHold({ service, userId, credits, refType = "job", refId, note }) {
  if (!userId) throw new Error("A customer is required.");
  const key = releaseKey(refId);
  const existing = await existingByKey(service, key);
  if (existing) return { ok: true, duplicate: true, transaction: existing };

  const account = await accountFor(service, userId);
  const planned = planRelease(account, credits);
  if (!planned.ok) return { ok: false, reason: planned.reason };

  return writeEntry({
    service,
    userId,
    kind: "release",
    tokens: 0,
    reservedDelta: -planned.amount,
    next: planned,
    note: note ?? "Credits returned",
    refType,
    refId,
    key,
  });
}

export async function refundCredits({ service, userId, credits, refType = "job", refId, note, actorEmail }) {
  if (!userId) throw new Error("A customer is required.");
  const key = refundKey(refId);
  const existing = await existingByKey(service, key);
  if (existing) return { ok: true, duplicate: true, transaction: existing };

  const account = await accountFor(service, userId);
  const planned = planRefund(account, credits);
  if (!planned.ok) return { ok: false, reason: planned.reason };

  return writeEntry({
    service,
    userId,
    kind: "refund",
    tokens: planned.amount,
    reservedDelta: 0,
    next: planned,
    note: note ?? "Refund",
    refType,
    refId,
    key,
    actorEmail,
    lifetime: {
      purchased: account.lifetime_purchased ?? 0,
      spent: account.lifetime_spent ?? 0,
      refunded: Number(account.lifetime_refunded ?? 0) + planned.amount,
    },
  });
}

// Operator correction, signed. A negative result is refused unless the platform policy allows it.
export async function adjustCredits({
  service,
  userId,
  credits,
  allowNegative = false,
  note,
  refType = "admin",
  refId,
  actorEmail,
}) {
  if (!userId) throw new Error("A customer is required.");
  const account = await accountFor(service, userId);
  const planned = planAdjustment(account, credits, { allowNegative });
  if (!planned.ok) return { ok: false, reason: planned.reason };

  const positive = Number(credits) > 0;
  return writeEntry({
    service,
    userId,
    kind: positive ? "admin_credit" : "admin_debit",
    tokens: positive ? planned.amount : -planned.amount,
    reservedDelta: 0,
    next: planned,
    note: note ?? (positive ? "Operator credit" : "Operator debit"),
    refType,
    refId,
    key: idempotencyKey("adjust", userId, refId ?? Date.now()),
    actorEmail,
  });
}

export async function listTransactions(service, userId, limit = 25) {
  return asItems(
    await service.entities.TokenTransaction.filter({ user_id: userId }, { sort: "-created_date", limit }),
  );
}

export async function listOrders(service, userId, limit = 12) {
  return asItems(await service.entities.Order.filter({ user_id: userId }, { sort: "-created_date", limit }));
}