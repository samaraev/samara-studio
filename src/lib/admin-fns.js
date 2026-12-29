// Operator-only server functions: pricing, promotions, token grants, test settlement and the
// business dashboard. Every one of them re-checks the role on the server; the browser's opinion
// of who it is never matters.

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { requireOwner } from "@/lib/admin-middleware";
import { isOwner } from "@/lib/admin";
import { accountState } from "@/lib/commerce/credits";
import { summarizeLedger } from "@/lib/commerce/ledger";
import { normalizeCode, planState } from "@/lib/commerce/pricing";

const store = () => import("@/lib/commerce/ledger.server");

function asItems(page) {
  return Array.isArray(page) ? page : page?.items ?? [];
}

function adminOnly(user) {
  if (!isOwner(user)) throw new Error("Only the workspace owner can do this.");
}

export const getAdminCommerce = createServerFn({ method: "GET" })
  .middleware([requireUser, requireOwner])
  .handler(async ({ context }) => {
    adminOnly(context.user);
    const service = context.getBase44().asServiceRole;
    const ledger = await store();

    const [settings, plans, promos, orders, accounts, auditPage, redemptionsPage, referralsPage, jobsPage] =
      await Promise.all([
        ledger.readSettings(service),
        service.entities.PricingPlan.list({ sort: "sort", limit: 50 }),
        service.entities.PromoCode.list({ sort: "-created_date", limit: 50 }),
        service.entities.Order.list({ sort: "-created_date", limit: 40 }),
        service.entities.TokenAccount.list({ sort: "-created_date", limit: 200 }),
        service.entities.AuditLog.list({ sort: "-created_date", limit: 30 }),
        service.entities.PromoRedemption.list({ sort: "-created_date", limit: 500 }),
        service.entities.Referral.list({ sort: "-created_date", limit: 500 }),
        service.entities.RenderJob.list({ sort: "-created_date", limit: 60 }),
      ]);

    // Holds for jobs that finished, failed or were cancelled since the operator last looked.
    const { reconcileUserJobs } = await import("@/lib/commerce/reconcile.server");
    const reconciled = await reconcileUserJobs({
      service,
      settings,
      jobs: asItems(jobsPage).filter((job) => ["completed", "failed", "cancelled"].includes(job.status)),
      actorEmail: context.user.email,
    }).catch(() => null);

    const accountsList = asItems(accounts);
    const credits = accountsList.reduce(
      (totals, row) => {
        const state = accountState(row);
        return {
          balance: totals.balance + state.balance,
          reserved: totals.reserved + state.reserved,
          available: totals.available + state.available,
          spent: totals.spent + state.spent,
          refunded: totals.refunded + state.refunded,
        };
      },
      { balance: 0, reserved: 0, available: 0, spent: 0, refunded: 0 },
    );

    const redemptions = asItems(redemptionsPage);
    const promoReport = asItems(promos).map((promo) => {
      const rows = redemptions.filter((row) => row.code_id === promo.id || row.code === promo.code);
      const maxUses = Number(promo.max_uses ?? 0);
      const uses = Number(promo.uses ?? 0);
      return {
        id: promo.id,
        code: promo.code,
        kind: promo.kind,
        value: promo.value,
        active: promo.active !== false,
        uses,
        max_uses: maxUses,
        remaining: maxUses > 0 ? Math.max(0, maxUses - uses) : null,
        applied: rows.filter((row) => row.status === "applied").length,
        used: rows.filter((row) => row.status === "used").length,
        rejected: rows.filter((row) => row.status === "rejected").length,
        discount_cents: rows
          .filter((row) => row.status !== "rejected")
          .reduce((sum, row) => sum + Number(row.discount_cents ?? 0), 0),
        credits_granted: rows
          .filter((row) => row.status !== "rejected")
          .reduce((sum, row) => sum + Number(row.tokens_granted ?? 0), 0),
      };
    });

    const referrals = asItems(referralsPage);
    const referralReport = {
      total: referrals.length,
      pending: referrals.filter((row) => row.status === "pending").length,
      qualified: referrals.filter((row) => row.status === "qualified").length,
      rewarded: referrals.filter((row) => row.status === "rewarded").length,
      rejected: referrals.filter((row) => row.status === "rejected").length,
      credits_rewarded: referrals
        .filter((row) => row.status === "rewarded")
        .reduce((sum, row) => sum + Number(row.reward_tokens ?? 0), 0),
      rows: referrals.slice(0, 25).map((row) => ({
        id: row.id,
        code: row.code,
        invited_email: row.invited_email,
        status: row.status,
        reward_tokens: row.reward_tokens,
        qualified_at: row.qualified_at,
      })),
    };

    const { paymentsStatus } = await import("@/lib/payments/provider.server");

    return {
      settings,
      // Each package is shown priced in both currencies, so the operator sees exactly what an
      // English visitor and a Russian visitor are quoted.
      plans: asItems(plans).map((plan) => ({
        ...plan,
        availability: planState({ plan, currency: plan.currency ?? "USD", includeHidden: true }),
        prices: {
          RUB: planState({ plan, currency: "RUB", includeHidden: true }),
          USD: planState({ plan, currency: "USD", includeHidden: true }),
        },
      })),
      promos: asItems(promos),
      orders: asItems(orders),
      accounts: accountsList,
      audit: asItems(auditPage),
      credits,
      promoReport,
      referralReport,
      payments: paymentsStatus(),
      reconciled,
      currency: settings.currency,
    };
  });

export const savePlatformSettings = createServerFn({ method: "POST" })
  .middleware([requireUser, requireOwner])
  .validator(
    z.object({
      currency: z.string().min(3).max(3).optional(),
      tokens_per_video: z.number().int().min(0).max(10000).optional(),
      enforce_token_balance: z.boolean().optional(),
      refund_failed_jobs: z.boolean().optional(),
      refund_cancelled_jobs: z.boolean().optional(),
      allow_negative_balance: z.boolean().optional(),
      cost_model: z
        .object({
          mode: z.enum(["flat", "usage"]).optional(),
          flat_credits: z.number().int().min(0).max(1000).optional(),
          per_source_minute: z.number().min(0).max(1000).optional(),
          per_analysis_minute: z.number().min(0).max(1000).optional(),
          per_gpu_minute: z.number().min(0).max(1000).optional(),
          per_render_minute: z.number().min(0).max(1000).optional(),
          per_output_minute: z.number().min(0).max(1000).optional(),
          per_model_call: z.number().min(0).max(1000).optional(),
          minimum_credits: z.number().int().min(0).max(1000).optional(),
          rounding: z.enum(["ceil", "round"]).optional(),
        })
        .partial()
        .optional(),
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
  .middleware([requireUser, requireOwner])
  .validator(
    z.object({
      code: z.string().min(2).max(40),
      name_en: z.string().min(1).max(80),
      name_ru: z.string().max(80).optional(),
      description_en: z.string().max(240).optional(),
      description_ru: z.string().max(240).optional(),
      tokens: z.number().int().min(1).max(100000),
      price_cents: z.number().int().min(0).max(10000000).optional(),
      price_cents_rub: z.number().int().min(0).max(10000000).optional(),
      price_cents_usd: z.number().int().min(0).max(10000000).optional(),
      promo_price_cents: z.number().int().min(0).max(10000000).optional(),
      promo_price_cents_rub: z.number().int().min(0).max(10000000).optional(),
      promo_price_cents_usd: z.number().int().min(0).max(10000000).optional(),
      trial: z.boolean().optional(),
      price_version: z.string().max(40).optional(),
      promo_ends_at: z.string().max(40).optional(),
      available_from: z.string().max(40).optional(),
      available_until: z.string().max(40).optional(),
      visibility: z.enum(["public", "hidden"]).optional(),
      eligibility: z.enum(["all", "new_customers", "existing_customers"]).optional(),
      credit_valid_days: z.number().int().min(0).max(3650).optional(),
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

    const { promo_ends_at, available_from, available_until, ...rest } = data;
    const payload = {
      ...rest,
      code,
      ...(promo_ends_at ? { promo_ends_at } : {}),
      ...(available_from ? { available_from } : {}),
      ...(available_until ? { available_until } : {}),
    };
    const saved = existing
      ? await service.entities.PricingPlan.update(existing.id, payload)
      : await service.entities.PricingPlan.create(payload);

    await ledger.audit(service, {
      actor_id: context.user.id,
      actor_email: context.user.email ?? "",
      action: existing ? "plan.updated" : "plan.created",
      target_type: "PricingPlan",
      target_id: saved.id,
      summary: `${code}: ${saved.tokens} videos, ${saved.price_cents_rub ?? "—"} RUB / ${saved.price_cents_usd ?? "—"} USD minor units`,
      details: {
        price_cents_rub: saved.price_cents_rub ?? null,
        price_cents_usd: saved.price_cents_usd ?? null,
        trial: saved.trial === true,
        visibility: saved.visibility ?? "public",
      },
    });
    return saved;
  });

export const savePromoCode = createServerFn({ method: "POST" })
  .middleware([requireUser, requireOwner])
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
  .middleware([requireUser, requireOwner])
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
    if (!data.tokens) throw new Error("A credit amount is required.");
    const service = context.getBase44().asServiceRole;
    const ledger = await store();
    const settings = await ledger.readSettings(service);

    const result = await ledger.adjustCredits({
      service,
      userId: data.userId,
      credits: data.tokens,
      allowNegative: settings.allow_negative_balance === true,
      note: data.note || (data.tokens > 0 ? "Operator credit" : "Operator debit"),
      refType: "admin",
      refId: data.idempotencyKey || String(Date.now()),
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
  .middleware([requireUser, requireOwner])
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
    // Usage limits are checked again at settlement, because a code can be exhausted between the order
    // being created and the payment arriving. A code at its limit is refused, never exceeded.
    for (const redemption of redemptions) {
      const promo = redemption.code_id
        ? await service.entities.PromoCode.get(redemption.code_id).catch(() => null)
        : null;
      if (!promo) {
        await service.entities.PromoRedemption.update(redemption.id, { status: "used" });
        continue;
      }
      const maxUses = Number(promo.max_uses ?? 0);
      const uses = Number(promo.uses ?? 0);
      if (maxUses > 0 && uses >= maxUses) {
        await service.entities.PromoRedemption.update(redemption.id, {
          status: "rejected",
          note: "Code reached its usage limit before this order settled.",
        });
        continue;
      }
      await service.entities.PromoRedemption.update(redemption.id, { status: "used" });
      await service.entities.PromoCode.update(promo.id, { uses: uses + 1 });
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
  .middleware([requireUser, requireOwner])
  .handler(async ({ context }) => {
    adminOnly(context.user);
    const service = context.getBase44().asServiceRole;
    const ledger = await store();

    const [
      usersPage,
      projectsPage,
      jobsPage,
      ordersPage,
      txPage,
      mediaUsage,
      redemptionsPage,
      referralsPage,
      workersPage,
    ] = await Promise.all([
        service.entities.User.list({ limit: 500 }),
        service.entities.Project.list({ sort: "-created_date", limit: 500 }),
        service.entities.RenderJob.list({ sort: "-created_date", limit: 500 }),
        service.entities.Order.list({ sort: "-created_date", limit: 500 }),
        service.entities.TokenTransaction.list({ sort: "-created_date", limit: 1000 }),
        service.entities.MediaAsset.aggregate({ query: {}, sum: ["size_bytes"] }),
        service.entities.PromoRedemption.list({ limit: 500 }),
        service.entities.Referral.list({ limit: 500 }),
        service.entities.Worker.list({ sort: "-last_seen_at", limit: 5 }),
      ]);

    const users = asItems(usersPage);
    const projects = asItems(projectsPage);
    const jobs = asItems(jobsPage);
    const orders = asItems(ordersPage);
    const transactions = asItems(txPage);
    const redemptions = asItems(redemptionsPage);
    const referrals = asItems(referralsPage);
    const workers = asItems(workersPage);

    const now = Date.now();
    const monthAgo = now - 30 * 24 * 60 * 60 * 1000;
    const completedJobs = jobs.filter((job) => job.status === "completed" && job.claimed_at && job.completed_at);
    const durations = completedJobs
      .map((job) => new Date(job.completed_at).getTime() - new Date(job.claimed_at).getTime())
      .filter((ms) => Number.isFinite(ms) && ms > 0);

    const paidOrders = orders.filter((order) => order.status === "paid");
    const ledgerTotals = summarizeLedger(transactions);
    const mediaRow = mediaUsage?.rows?.[0] ?? {};

    // "Active" is measured, not estimated: an account that created a project or a job in the window.
    const activeOwners = new Set(
      [...projects, ...jobs]
        .filter((record) => record.created_date && new Date(record.created_date).getTime() >= monthAgo)
        .map((record) => record.created_by_id)
        .filter(Boolean),
    );
    const revenueByCurrency = paidOrders.reduce((map, order) => {
      const code = order.currency ?? "EUR";
      map[code] = (map[code] ?? 0) + Number(order.total_cents ?? 0);
      return map;
    }, {});

    return {
      customers: {
        total: users.length,
        new30: users.filter((user) => user.created_date && new Date(user.created_date).getTime() >= monthAgo).length,
        active: activeOwners.size,
        suspended: users.filter((user) => user.suspended === true).length,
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
        queued: jobs.filter((job) => job.status === "queued").length,
        running: jobs.filter((job) =>
          ["downloading", "analysing", "rendering", "uploading", "cleaning"].includes(job.status),
        ).length,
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
        tokensReserved: transactions.reduce((sum, row) => sum + Number(row.reserved_delta ?? 0), 0),
        tokensRefunded: transactions
          .filter((row) => row.kind === "refund")
          .reduce((sum, row) => sum + Number(row.tokens ?? 0), 0),
        pendingOrders: orders.filter((order) => ["draft", "pending"].includes(order.status)).length,
        revenueByCurrency,
        promoRedemptions: redemptions.filter((row) => row.status !== "rejected").length,
        referrals: referrals.length,
        referralsRewarded: referrals.filter((row) => row.status === "rewarded").length,
        currency: (await ledger.readSettings(service)).currency,
      },
      storage: {
        files: Number(mediaRow.count ?? 0),
        bytes: Number(mediaRow.sum_size_bytes ?? 0),
      },
      machines: workers.map((worker) => ({
        name: worker.name ?? worker.worker_id ?? "Windows worker",
        status: worker.paused ? "paused" : worker.status ?? "offline",
        last_seen_at: worker.last_seen_at ?? null,
        online: worker.last_seen_at
          ? Date.now() - new Date(worker.last_seen_at).getTime() < 90 * 1000
          : false,
        worker_version: worker.worker_version ?? "",
      })),
      errors: jobs
        .filter((job) => job.status === "failed")
        .slice(0, 5)
        .map((job) => ({
          id: job.id,
          project_id: job.project_id,
          kind: job.kind,
          error: job.error ?? "",
          created_date: job.created_date,
        })),
    };
  });

export const listAuditLog = createServerFn({ method: "GET" })
  .middleware([requireUser, requireOwner])
  .handler(async ({ context }) => {
    adminOnly(context.user);
    const service = context.getBase44().asServiceRole;
    const page = await service.entities.AuditLog.list({ sort: "-created_date", limit: 100 });
    return asItems(page);
  });

// Reconcile every recent job: settle what completed, release what failed or was cancelled. Safe to
// press repeatedly, because each movement is idempotent on the job's own ledger key.
export const reconcileCredits = createServerFn({ method: "POST" })
  .middleware([requireUser, requireOwner])
  .handler(async ({ context }) => {
    adminOnly(context.user);
    const service = context.getBase44().asServiceRole;
    const ledger = await store();
    const settings = await ledger.readSettings(service);
    const page = await service.entities.RenderJob.list({ sort: "-created_date", limit: 100 });
    const { reconcileJobs } = await import("@/lib/commerce/reconcile.server");
    const summary = await reconcileJobs({
      service,
      settings,
      jobs: asItems(page),
      actorEmail: context.user.email,
    });

    await ledger.audit(service, {
      actor_id: context.user.id,
      actor_email: context.user.email ?? "",
      action: "credits.reconciled",
      target_type: "RenderJob",
      target_id: "",
      summary: `checked ${summary.checked}, settled ${summary.settled}, released ${summary.released}, refunded ${summary.refunded}, refused ${summary.refused}`,
      details: { actions: summary.actions.slice(0, 40) },
    });

    return summary;
  });

// An explicit operator refund for a job that was charged. One refund per job: the ledger key is
// derived from the job id, so pressing it twice returns the first refund instead of paying twice.
export const refundJobCredits = createServerFn({ method: "POST" })
  .middleware([requireUser, requireOwner])
  .validator(z.object({ jobId: z.string().min(1), note: z.string().max(240).optional() }))
  .handler(async ({ data, context }) => {
    adminOnly(context.user);
    const service = context.getBase44().asServiceRole;
    const ledger = await store();
    const job = await service.entities.RenderJob.get(data.jobId);
    const userId = job.created_by_id;
    if (!userId) return { ok: false, reason: "no_owner" };

    const { jobLedger } = await import("@/lib/commerce/reconcile.server");
    const rows = await jobLedger(service, userId, job.id);
    const charged = rows
      .filter((row) => row.kind === "spend")
      .reduce((sum, row) => sum + Math.abs(Number(row.tokens ?? 0)), 0);
    const refunded = rows
      .filter((row) => row.kind === "refund")
      .reduce((sum, row) => sum + Math.abs(Number(row.tokens ?? 0)), 0);
    if (!charged) return { ok: false, reason: "nothing_charged" };
    if (refunded >= charged) return { ok: false, reason: "already_refunded" };

    const result = await ledger.refundCredits({
      service,
      userId,
      credits: charged - refunded,
      refId: job.id,
      note: data.note || `Refund for job ${job.id.slice(0, 8)}`,
      actorEmail: context.user.email ?? "",
    });

    await ledger.audit(service, {
      actor_id: context.user.id,
      actor_email: context.user.email ?? "",
      action: "credits.refunded",
      target_type: "RenderJob",
      target_id: job.id,
      summary: `${charged - refunded} credits refunded`,
      result: result.ok ? "ok" : "refused",
      details: { reason: result.reason ?? "" },
    });

    return result;
  });