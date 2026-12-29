// Customer-facing commercial server functions: wallet, plans, orders, promo codes, referrals.
//
// No payment provider is connected yet, so an order is created in `pending` and never charges a
// card. Tokens are credited only when an operator settles a test order or grants a credit, which
// keeps the ledger honest: no money moves, no token appears without a transaction.

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { assertActive } from "@/lib/account/suspension";
import { accountState } from "@/lib/commerce/credits";
import {
  currencyForLang,
  normalizeCode,
  orderTotals,
  planState,
  promoState,
  trialEligibility,
} from "@/lib/commerce/pricing";

const store = () => import("@/lib/commerce/ledger.server");

function asItems(page) {
  return Array.isArray(page) ? page : page?.items ?? [];
}

export const getBillingOverview = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(z.object({ lang: z.enum(["en", "ru"]).optional() }).optional())
  .handler(async ({ data, context }) => {
    const service = context.getBase44().asServiceRole;
    // The site language decides the currency (English -> USD, Russian -> RUB). The browser sends a
    // language, never an amount: every figure below comes from the package record on the server.
    const currency = currencyForLang(data?.lang);
    const ledger = await store();
    const settings = await ledger.readSettings(service);
    const account = await ledger.accountFor(service, context.user.id, {
      email: context.user.email,
      currency: settings.currency,
    });

    const [plansPage, orders, transactions, referrals, redemptionsPage, jobsPage] = await Promise.all([
      service.entities.PricingPlan.filter({ active: true }, { sort: "sort", limit: 20 }),
      ledger.listOrders(service, context.user.id, 12),
      ledger.listTransactions(service, context.user.id, 30),
      service.entities.Referral.filter({ referrer_id: context.user.id }, { sort: "-created_date", limit: 20 }),
      service.entities.PromoRedemption.filter({ user_id: context.user.id }, { limit: 50 }),
      service.entities.RenderJob.filter(
        { created_by_id: context.user.id },
        { sort: "-created_date", limit: 10 },
      ),
    ]);

    // Before the wallet is shown, settle or release any hold whose job has finished, failed or been
    // cancelled. This is the only place a credit charge can happen for a customer.
    const { reconcileUserJobs } = await import("@/lib/commerce/reconcile.server");
    await reconcileUserJobs({
      service,
      settings,
      jobs: asItems(jobsPage).filter((job) => ["completed", "failed", "cancelled"].includes(job.status)),
      actorEmail: context.user.email,
    }).catch(() => null);

    const fresh = await ledger.accountFor(service, context.user.id, {
      email: context.user.email,
      currency: settings.currency,
    });
    const state = accountState(fresh);
    const paidOrders = orders.filter((order) => order.status === "paid").length;
    const plans = asItems(plansPage)
      .map((plan) => ({ plan, priced: planState({ plan, currency, hasPaidOrder: paidOrders > 0 }) }))
      .filter((row) => row.priced.visible)
      .map((row) => ({
        ...row.plan,
        currency: row.priced.currency,
        price_effective_cents: row.priced.priceCents,
        promo_live: row.priced.promoLive,
        trial: row.priced.trial,
        purchasable: row.priced.purchasable,
        unavailable_reason: row.priced.reason,
      }));
    const { paymentsStatus } = await import("@/lib/payments/provider.server");

    return {
      account: {
        balance: state.balance,
        reserved: state.reserved,
        available: state.available,
        spent: state.spent,
        refunded: state.refunded,
        lifetime_purchased: fresh.lifetime_purchased ?? 0,
        lifetime_spent: state.spent,
        currency: fresh.currency ?? settings.currency,
        referralCode: fresh.referral_code ?? ledger.referralCodeFor(context.user.id),
        referredBy: fresh.referred_by_code ?? "",
      },
      settings: {
        currency: settings.currency,
        creditsPerVideo: settings.tokens_per_video,
        enforceCredits: settings.enforce_token_balance === true,
        referralRewardCredits: settings.referral_reward_tokens,
        costMode: settings.cost_model?.mode ?? "flat",
      },
      currency,
      plans,
      orders,
      transactions,
      referrals: asItems(referrals),
      redemptions: asItems(redemptionsPage),
      payments: paymentsStatus(),
    };
  });

export const validatePromoCode = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      code: z.string().min(1).max(32),
      planCode: z.string().min(1).max(40),
      lang: z.enum(["en", "ru"]).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const service = context.getBase44().asServiceRole;
    const plan = asItems(
      await service.entities.PricingPlan.filter({ code: data.planCode, active: true }, { limit: 1 }),
    )[0];
    if (!plan) return { ok: false, reason: "unknown_plan" };

    const code = normalizeCode(data.code);
    const promo = asItems(await service.entities.PromoCode.filter({ code }, { limit: 1 }))[0];
    if (!promo) return { ok: false, reason: "unknown_code" };

    const [redemptions, paidOrders] = await Promise.all([
      service.entities.PromoRedemption.filter({ user_id: context.user.id, code }, { limit: 20 }),
      service.entities.Order.filter({ user_id: context.user.id, status: "paid" }, { limit: 1 }),
    ]);

    const priced = planState({
      plan,
      currency: currencyForLang(data.lang),
      hasPaidOrder: asItems(paidOrders).length > 0,
    });
    const totals = orderTotals({
      priceCents: priced.priceCents,
      promo,
      customerRedemptions: asItems(redemptions).filter((row) => row.status !== "rejected").length,
      hasPaidOrder: asItems(paidOrders).length > 0,
    });

    return {
      ok: totals.promoOk,
      reason: totals.promoOk ? "ok" : totals.promoReason,
      totals,
      plan: {
        code: plan.code,
        tokens: plan.tokens,
        price_cents: priced.priceCents,
        currency: priced.currency,
      },
    };
  });

export const createTokenOrder = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      planCode: z.string().min(1).max(40),
      promoCode: z.string().max(32).optional(),
      lang: z.enum(["en", "ru"]).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    assertActive(context.user);
    const service = context.getBase44().asServiceRole;
    const ledger = await store();
    // Currency comes from the site language, and the amount comes from the package record in that
    // currency. The caller supplies neither, so a manipulated payload cannot buy 50 videos for 1 USD.
    const currency = currencyForLang(data.lang);

    const plan = asItems(
      await service.entities.PricingPlan.filter({ code: data.planCode, active: true }, { limit: 1 }),
    )[0];
    if (!plan) return { ok: false, reason: "unknown_plan" };

    let promo = null;
    const code = data.promoCode ? normalizeCode(data.promoCode) : "";
    if (code) {
      promo = asItems(await service.entities.PromoCode.filter({ code }, { limit: 1 }))[0];
      if (!promo) return { ok: false, reason: "unknown_code" };
    }

    const [redemptions, paidOrders] = await Promise.all([
      promo
        ? service.entities.PromoRedemption.filter({ user_id: context.user.id, code }, { limit: 20 })
        : Promise.resolve({ items: [] }),
      service.entities.Order.filter({ user_id: context.user.id, status: "paid" }, { limit: 1 }),
    ]);

    const hasPaidOrder = asItems(paidOrders).length > 0;
    const priced = planState({ plan, currency, hasPaidOrder });
    if (!priced.purchasable) return { ok: false, reason: priced.reason };

    // The free trial is taken once per customer, whatever the UI does.
    if (priced.trial) {
      const history = asItems(
        await service.entities.Order.filter({ user_id: context.user.id, plan_code: plan.code }, { limit: 20 }),
      );
      const trial = trialEligibility({ plan, orders: history });
      if (!trial.ok) return { ok: false, reason: trial.reason };
    }

    const totals = orderTotals({
      priceCents: priced.priceCents,
      promo,
      customerRedemptions: asItems(redemptions).filter((row) => row.status !== "rejected").length,
      hasPaidOrder,
    });

    if (promo && !totals.promoOk) return { ok: false, reason: totals.promoReason };

    const order = await service.entities.Order.create({
      user_id: context.user.id,
      email: context.user.email ?? "",
      plan_code: plan.code,
      plan_name: (data.lang === "ru" ? plan.name_ru : plan.name_en) || plan.name_en || plan.code,
      tokens: plan.tokens,
      bonus_tokens: totals.bonusTokens,
      subtotal_cents: totals.subtotalCents,
      discount_cents: totals.discountCents,
      total_cents: totals.totalCents,
      // The order keeps the currency it was created in for good. Nothing later converts it.
      currency: priced.currency,
      promo_code: promo?.code ?? "",
      status: "pending",
      provider: "manual",
      test_mode: true,
      note: "Created without a payment provider. No card was charged.",
    });

    if (promo) {
      await service.entities.PromoRedemption.create({
        user_id: context.user.id,
        code: promo.code,
        code_id: promo.id,
        order_id: order.id,
        discount_cents: totals.discountCents,
        tokens_granted: 0,
        status: "applied",
        note: "Awaiting payment.",
      });
    }

    await ledger.audit(service, {
      actor_id: context.user.id,
      actor_email: context.user.email ?? "",
      action: "order.created",
      target_type: "Order",
      target_id: order.id,
      summary: `${plan.tokens} tokens, ${totals.totalCents} ${order.currency} cents`,
      details: { promo: promo?.code ?? "", test_mode: true },
    });

    return {
      ok: true,
      order,
      totals,
      payment: {
        configured: false,
        message: "Payments are not connected yet. The order is saved and awaiting payment.",
      },
    };
  });

export const cancelOwnOrder = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ orderId: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    const service = context.getBase44().asServiceRole;
    const order = await service.entities.Order.get(data.orderId);
    if (order.user_id !== context.user.id) throw new Error("That order belongs to another customer.");
    if (order.status !== "pending") return { ok: false, reason: "not_pending" };

    const updated = await service.entities.Order.update(order.id, {
      status: "cancelled",
      note: "Cancelled by the customer before payment.",
    });
    const redemptions = asItems(
      await service.entities.PromoRedemption.filter({ order_id: order.id }, { limit: 5 }),
    );
    for (const redemption of redemptions) {
      await service.entities.PromoRedemption.update(redemption.id, { status: "rejected" });
    }
    return { ok: true, order: updated };
  });

// Referral codes: the customer's own code lives on their token account, so it exists before the
// first invite. A referral is only rewarded after an operator settles a qualifying order.
export const applyReferralCode = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ code: z.string().min(3).max(32) }))
  .handler(async ({ data, context }) => {
    const service = context.getBase44().asServiceRole;
    const ledger = await store();
    const code = normalizeCode(data.code);
    const settings = await ledger.readSettings(service);
    const me = await ledger.accountFor(service, context.user.id, {
      email: context.user.email,
      currency: settings.currency,
    });

    if (me.referred_by_code) return { ok: false, reason: "already_referred" };
    if (normalizeCode(me.referral_code) === code) return { ok: false, reason: "self_referral" };

    const referrer = asItems(await service.entities.TokenAccount.filter({ referral_code: code }, { limit: 1 }))[0];
    if (!referrer) return { ok: false, reason: "unknown_code" };
    if (referrer.user_id === context.user.id) return { ok: false, reason: "self_referral" };

    const existing = asItems(
      await service.entities.Referral.filter({ invited_user_id: context.user.id }, { limit: 1 }),
    )[0];
    if (existing) return { ok: false, reason: "already_referred" };

    const referral = await service.entities.Referral.create({
      code,
      referrer_id: referrer.user_id,
      invited_user_id: context.user.id,
      invited_email: context.user.email ?? "",
      status: "pending",
      reward_tokens: settings.referral_reward_tokens,
      note: "Awaiting a qualifying purchase.",
    });

    await service.entities.TokenAccount.update(me.id, { referred_by_code: code });
    return { ok: true, referral };
  });

// Read-only preview so the checkout can show what a code would do before an order exists.
export const previewPromo = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ code: z.string().min(1).max(32), priceCents: z.number().int().min(0) }))
  .handler(async ({ data, context }) => {
    const service = context.getBase44().asServiceRole;
    const code = normalizeCode(data.code);
    const promo = asItems(await service.entities.PromoCode.filter({ code }, { limit: 1 }))[0];
    if (!promo) return { ok: false, reason: promoState({ promo: null }).reason };
    const totals = orderTotals({ priceCents: data.priceCents, promo });
    return { ok: totals.promoOk, reason: totals.promoOk ? "ok" : totals.promoReason, totals };
  });