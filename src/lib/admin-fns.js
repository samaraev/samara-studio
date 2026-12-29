// Operator-only server functions: pricing, promotions, token grants, test settlement and the
// business dashboard. Every one of them re-checks the role on the server; the browser's opinion
// of who it is never matters.

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { summarizeLedger } from "@/lib/commerce/ledger";
import { normalizeCode } from "@/lib/commerce/pricing";

const store = () => import("@/lib/commerce/ledger.server");

function asItems(page) {
  return Array.isArray(page) ? page : page?.items ?? [];
}

function adminOnly(user) {
  if (user?.role !== "admin") throw new Error("Only the workspace operator can do this.");
}

export const getAdminCommerce = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    adminOnly(context.user);
    const service = context.getBase44().asServiceRole;
    const ledger = await store();

    const [settings, plans, promos, orders, accounts, auditPage] = await Promise.all([
      ledger.readSettings(service),
      service.entities.PricingPlan.list({ sort: "sort", limit: 50 }),
      service.entities.PromoCode.list({ sort: "-created_date", limit: 50 }),
      service.entities.Order.list({ sort: "-created_date", limit: 40 }),
      service.entities.TokenAccount.list({ sort: "-created_date", limit: 100 }),
      service.entities.AuditLog.list({ sort: "-created_date", limit: 30 }),
    ]);

    return {
      settings,
      plans: asItems(plans),
      promos: asItems(promos),
      orders: asItems(orders),
      accounts: asItems(accounts),
      audit: asItems(auditPage),
      currency: settings.currency,
    };
  });

export const savePlatformSettings = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      currency: z.string().min(3).max(3).optional(),
      tokens_per_video: z.number().int().min(0).max(10000).optional(),
      enforce_token_balance: z.boolean().optional(),
      referral_reward_tokens: z.number().int().min(0).max(10000).optional(),
      referral_qualifying_tokens: z.number().int().min(0).max(10000).optional(),
      new_customer_bonus_tokens: z.number().int().min(0).max(10000).optional(),
      undownloaded_days: z.number().int().min(1).max(365).optional(),
      after_download_hours: z.number().int().min(1).max(720).optional(),
      note: z.string().max(500).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    adminOnly(context.user);
    const service = context.getBase44().asServiceRole;
    const ledger = await store();
    const saved = await ledger.saveSettingsRecord(service, data);
    await ledger.audit(service, {
      actor_id: context.user.id,
      actor_email: context.user.email ?? "",
      action: "settings.saved",
      target_type: "PlatformSettings",
      target_id: saved.id,
      summary: "Platform commercial settings updated",
      details: data,
    });
    return saved;
  });

export const savePricingPlan = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      code: z.string().min(2).max(40),
      name_en: z.string().min(1).max(80),
      name_ru: z.string().max(80).optional(),
      description_en: z.string().max(240).optional(),
      description_ru: z.string().max(240).optional(),
      tokens: z.number().int().min(1).max(100000),
      price_cents: z.number().int().min(0).max(10000000),
      currency: z.string().min(3).max(3).optional(),
      active: z.boolean().optional(),
      sort: z.number().int().min(0).max(1000).optional(),
      badge_en: z.string().max(40).optional(),
      badge_ru: z.string().max(40).optional(),
      highlight: z.boolean().optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    adminOnly(context.user);
    const service = context.getBase44().asServiceRole;
    const ledger = await store();
    const code = normalizeCode(data.code);

    const existing = asItems(
      await service.entities.PricingPlan.filter({ code }, { limit: 1 }),
    )[0];

    const saved = existing
      ? await service.entities.PricingPlan.update(existing.id, { ...data, code })
      : await service.entities.PricingPlan.create({ ...data, code });

    await ledger.audit(service, {
      actor_id: context.user.id,
      actor_email: context.user.email ?? "",
      action: existing ? "plan.updated" : "plan.created",
      target_type: "PricingPlan",
      target_id: saved.id,
      summary: `${code}: ${saved.tokens} tokens for ${saved.price_cents} cents`,
    });
    return saved;
  });

export const savePromoCode = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      code: z.string().min(2).max(32),
      kind: z.enum(["percent", "fixed", "tokens"]),
      value: z.number().min(0).max(1000000),
      active: z.boolean().optional(),
      max_uses: z.number().int().min(0).max(100000).optional(),
      per_customer_limit: z.number().int().min(0).max(100).optional(),
      first_order_only: z.boolean().optional(),
      expires_at: z.string().max(40).optional(),
      note: z.string().max(240).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    adminOnly(context.user);
    const service = context.getBase44().asServiceRole;
    const ledger = await store();
    const code = normalizeCode(data.code);
    if (!code) throw new Error("A code needs at least one letter or digit.");

    const existing = asItems(await service.entities.PromoCode.filter({ code }, { limit: 1 }))[0];
    const { expires_at: expiresAt, ...rest } = data;
    const payload = { ...rest, code, ...(expiresAt ? { expires_at: expiresAt } : {}) };
    const saved = existing
      ? await service.entities.PromoCode.update(existing.id, payload)
      : await service.entities.PromoCode.create(payload);

    await ledger.audit(service, {
      actor_id: context.user.id,
      actor_email: context.user.email ?? "",
      action: existing ? "promo.updated" : "promo.created",
      target_type: "PromoCode",
      target_id: saved.id,
      summary: `${code}: ${saved.kind} ${saved.value}`,
    });
    return saved;
  });

export const grantTokens = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      userId: z.string().min(1),
      tokens: z.number().int().min(-100000).max(100000),
      note: z.string().max(240).optional(),
      idempotencyKey: z.string().max(160).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    adminOnly(context.user);
    if (!data.tokens) throw new Error("A token amount is required.");
    const service = context.getBase44().asServiceRole;
    const ledger = await store();

    const result = await ledger.postTransaction({
      service,
      userId: data.userId,
      kind: data.tokens > 0 ? "admin_credit" : "admin_debit",
      tokens: Math.abs(data.tokens),
      note: data.note || (data.tokens > 0 ? "Operator credit" : "Operator debit"),
      refType: "admin",
      refId: context.user.id,
      idempotencyKey: data.idempotencyKey,
      actorEmail: context.user.email ?? "",
    });

    await ledger.audit(service, {
      actor_id: context.user.id,
      actor_email: context.user.email ?? "",
      action: data.tokens > 0 ? "tokens.credited" : "tokens.debited",
      target_type: "TokenAccount",
      target_id: data.userId,
      summary: `${data.tokens} tokens`,
      result: result.ok ? "ok" : "refused",
      details: { reason: result.reason ?? "", duplicate: result.duplicate === true },
    });

    return result;
  });

// Test-mode settlement: no money moves, but the ledger, promo usage and referral reward follow the
// same path a real payment will take, so the commercial system can be tested end to end.
export const settleTestOrder = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ orderId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    adminOnly(context.user);
    const service = context.getBase44().asServiceRole;
    const ledger = await store();
    const settings = await ledger.readSettings(service);

    const order = await service.entities.Order.get(data.orderId);
    if (order.status === "paid") return { ok: true, duplicate: true, order };
    if (order.status !== "pending") return { ok: false, reason: "not_pending" };

    const tokens = Number(order.tokens ?? 0) + Number(order.bonus_tokens ?? 0);
    const charge = await ledger.postTransaction({
      service,
      userId: order.user_id,
      kind: "purchase",
      tokens,
      note: `${order.plan_name || order.plan_code} (test settlement)`,
      refType: "order",
      refId: order.id,
      idempotencyKey: `order:${order.id}`,
      actorEmail: context.user.email ?? "",
    });
    if (!charge.ok) return { ok: false, reason: charge.reason };

    const paid = await service.entities.Order.update(order.id, {
      status: "paid",
      paid_at: new Date().toISOString(),
      note: "Settled in test mode by the operator. No payment was taken.",
    });

    const redemptions = asItems(
      await service.entities.PromoRedemption.filter({ order_id: order.id }, { limit: 5 }),
    );
    for (const redemption of redemptions) {
      await service.entities.PromoRedemption.update(redemption.id, { status: "used" });
      const promo = await service.entities.PromoCode.get(redemption.code_id).catch(() => null);
      if (promo) {
        await service.entities.PromoCode.update(promo.id, { uses: Number(promo.uses ?? 0) + 1 });
      }
    }

    // A referral is rewarded only once, only for a qualifying purchase, and only to the referrer.
    let referralRewarded = false;
    if (Number(order.tokens ?? 0) >= Number(settings.referral_qualifying_tokens ?? 0)) {
      const referral = asItems(
        await service.entities.Referral.filter(
          { invited_user_id: order.user_id, status: "pending" },
          { limit: 1 },
        ),
      )[0];
      if (referral) {
        const reward = await ledger.postTransaction({
          service,
          userId: referral.referrer_id,
          kind: "referral_reward",
          tokens: Number(referral.reward_tokens ?? settings.referral_reward_tokens ?? 0),
          note: "Referral reward",
          refType: "referral",
          refId: referral.id,
          idempotencyKey: `referral:${referral.id}`,
          actorEmail: context.user.email ?? "",
        });
        if (reward.ok) {
          await service.entities.Referral.update(referral.id, {
            status: "rewarded",
            qualified_order_id: order.id,
            qualified_at: new Date().toISOString(),
          });
          referralRewarded = true;
        }
      }
    }

    await ledger.audit(service, {
      actor_id: context.user.id,
      actor_email: context.user.email ?? "",
      action: "order.settled_test",
      target_type: "Order",
      target_id: order.id,
      summary: `${tokens} tokens credited, referral rewarded: ${referralRewarded}`,
      details: { duplicate: charge.duplicate === true },
    });

    return { ok: true, order: paid, tokens, referralRewarded };
  });

export const getInsights = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    adminOnly(context.user);
    const service = context.getBase44().asServiceRole;
    const ledger = await store();

    const [usersPage, projectsPage, jobsPage, ordersPage, txPage, mediaUsage, redemptionsPage, referralsPage] =
      await Promise.all([
        service.entities.User.list({ limit: 500 }),
        service.entities.Project.list({ sort: "-created_date", limit: 500 }),
        service.entities.RenderJob.list({ sort: "-created_date", limit: 500 }),
        service.entities.Order.list({ sort: "-created_date", limit: 500 }),
        service.entities.TokenTransaction.list({ sort: "-created_date", limit: 1000 }),
        service.entities.MediaAsset.aggregate({ query: {}, sum: ["size_bytes"] }),
        service.entities.PromoRedemption.list({ limit: 500 }),
        service.entities.Referral.list({ limit: 500 }),
      ]);

    const users = asItems(usersPage);
    const projects = asItems(projectsPage);
    const jobs = asItems(jobsPage);
    const orders = asItems(ordersPage);
    const transactions = asItems(txPage);
    const redemptions = asItems(redemptionsPage);
    const referrals = asItems(referralsPage);

    const now = Date.now();
    const monthAgo = now - 30 * 24 * 60 * 60 * 1000;
    const completedJobs = jobs.filter((job) => job.status === "completed" && job.claimed_at && job.completed_at);
    const durations = completedJobs
      .map((job) => new Date(job.completed_at).getTime() - new Date(job.claimed_at).getTime())
      .filter((ms) => Number.isFinite(ms) && ms > 0);

    const paidOrders = orders.filter((order) => order.status === "paid");
    const ledgerTotals = summarizeLedger(transactions);
    const mediaRow = mediaUsage?.rows?.[0] ?? {};

    return {
      customers: {
        total: users.length,
        new30: users.filter((user) => user.created_date && new Date(user.created_date).getTime() >= monthAgo).length,
        capped: users.length >= 500,
      },
      projects: {
        total: projects.length,
        drafts: projects.filter((project) => project.status === "draft").length,
        processing: projects.filter((project) => ["analysing", "rendering"].includes(project.status)).length,
        delivered: projects.filter((project) => Boolean(project.preview_uri)).length,
        failed: projects.filter((project) => project.status === "failed").length,
        downloads: projects.reduce((sum, project) => sum + Number(project.download_count ?? 0), 0),
        capped: projects.length >= 500,
      },
      jobs: {
        total: jobs.length,
        completed: jobs.filter((job) => job.status === "completed").length,
        failed: jobs.filter((job) => job.status === "failed").length,
        active: jobs.filter((job) =>
          ["queued", "downloading", "analysing", "rendering", "uploading", "cleaning"].includes(job.status),
        ).length,
        averageMinutes: durations.length
          ? Math.round((durations.reduce((sum, ms) => sum + ms, 0) / durations.length / 60000) * 10) / 10
          : null,
      },
      commerce: {
        revenueCents: paidOrders.reduce((sum, order) => sum + Number(order.total_cents ?? 0), 0),
        orders: orders.length,
        paidOrders: paidOrders.length,
        tokensCredited: ledgerTotals.credited,
        tokensSpent: ledgerTotals.debited,
        promoRedemptions: redemptions.filter((row) => row.status !== "rejected").length,
        referrals: referrals.length,
        referralsRewarded: referrals.filter((row) => row.status === "rewarded").length,
        currency: (await ledger.readSettings(service)).currency,
      },
      storage: {
        files: Number(mediaRow.count ?? 0),
        bytes: Number(mediaRow.sum_size_bytes ?? 0),
      },
    };
  });

export const listAuditLog = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    adminOnly(context.user);
    const service = context.getBase44().asServiceRole;
    const page = await service.entities.AuditLog.list({ sort: "-created_date", limit: 100 });
    return asItems(page);
  });