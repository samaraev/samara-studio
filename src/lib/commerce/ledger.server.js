// Server-side token ledger. The only place a balance ever moves. Every move writes a transaction
// row with the resulting balance and, where the operation can repeat, an idempotency key, so a
// retried request cannot charge twice.
//
// These entities are admin-only at the database level: customers reach their own account through
// the server functions in commerce-fns.js, which filter by the signed-in user id. That keeps the
// commercial plane out of the browser entirely.

import { balanceAfter, canAfford, idempotencyKey } from "@/lib/commerce/ledger";

export { canAfford };

export const DEFAULT_SETTINGS = {
  currency: "EUR",
  tokens_per_video: 1,
  enforce_token_balance: false,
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
  return { ...DEFAULT_SETTINGS, ...(record ?? {}) };
}

export async function saveSettingsRecord(service, patch) {
  const record = asItems(await service.entities.PlatformSettings.list({ limit: 1 }))[0];
  if (record) return service.entities.PlatformSettings.update(record.id, patch);
  return service.entities.PlatformSettings.create({ ...DEFAULT_SETTINGS, ...patch });
}

// Every operator action that changes money, credit or delivery is recorded here.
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
    lifetime_purchased: 0,
    lifetime_spent: 0,
    currency: currency || settings.currency,
    referral_code: referralCodeFor(userId),
  });
}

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

  if (key) {
    const existing = asItems(
      await service.entities.TokenTransaction.filter({ idempotency_key: key }, { limit: 1 }),
    )[0];
    if (existing) {
      return {
        ok: true,
        duplicate: true,
        transaction: existing,
        account: await accountFor(service, userId),
      };
    }
  }

  const account = await accountFor(service, userId);
  const next = balanceAfter(account.balance ?? 0, kind, tokens);
  if (!next.ok) return { ok: false, reason: next.reason, balance: account.balance ?? 0 };

  const isPurchase = kind === "purchase" || kind === "refund";
  const updated = await service.entities.TokenAccount.update(account.id, {
    balance: next.balance,
    lifetime_purchased: isPurchase
      ? Number(account.lifetime_purchased ?? 0) + Math.abs(Number(tokens))
      : account.lifetime_purchased ?? 0,
    lifetime_spent:
      kind === "spend"
        ? Number(account.lifetime_spent ?? 0) + Math.abs(Number(tokens))
        : account.lifetime_spent ?? 0,
  });

  const transaction = await service.entities.TokenTransaction.create({
    user_id: userId,
    kind,
    tokens: next.delta,
    balance_after: next.balance,
    note: note ?? "",
    ref_type: refType ?? "",
    ref_id: refId ?? "",
    idempotency_key: key ?? idempotencyKey(kind, userId, Date.now()),
    status: "posted",
    actor_email: actorEmail ?? "",
  });

  return { ok: true, transaction, account: updated };
}

export async function listTransactions(service, userId, limit = 25) {
  return asItems(
    await service.entities.TokenTransaction.filter({ user_id: userId }, { sort: "-created_date", limit }),
  );
}

export async function listOrders(service, userId, limit = 12) {
  return asItems(await service.entities.Order.filter({ user_id: userId }, { sort: "-created_date", limit }));
}