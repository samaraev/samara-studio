import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Gift, Loader2, Ticket } from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import BalanceCard from "@/components/billing/BalanceCard";
import PlanGrid from "@/components/billing/PlanGrid";
import LedgerTable from "@/components/billing/LedgerTable";
import OrderList from "@/components/billing/OrderList";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  applyReferralCode,
  cancelOwnOrder,
  createTokenOrder,
  getBillingOverview,
} from "@/lib/commerce-fns";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authed/billing")({
  head: () => ({ meta: [{ title: "Credits — Samara Studio" }] }),
  component: BillingPage,
});

const COPY = {
  en: {
    title: "Credits",
    subtitle:
      "Credits pay for AI processing only. Editing the timeline, reviewing a preview and downloading a finished video never cost anything.",
    plans: "Packages",
    promo: "Promo code",
    promoHint: "Applied to your next purchase.",
    promoPlaceholder: "LAUNCH20",
    referral: "Referral code",
    referralHint: "Enter a friend's code before your first purchase.",
    apply: "Apply",
    history: "Orders",
    ledger: "Credit activity",
    freeOps:
      "Free: creating a project, uploading footage, editing the timeline, reviewing a preview, restoring a version and downloading a finished video.",
    billingEvent:
      "A credit is taken only when a video finishes processing. If processing fails or you cancel, the hold is released and nothing is charged.",
    paymentsOff:
      "Payments are not connected yet. An order is saved and settled manually by the studio, so no card is charged.",
    orderSaved: "Order saved. Payments are not connected yet.",
    referralSaved: "Referral code saved. The reward arrives after your first paid order.",
    cancelled: "Order cancelled.",
    reasons: {
      unknown_plan: "That package is no longer available.",
      unknown_code: "That code does not exist.",
      inactive: "That package is not on sale.",
      not_started: "That package is not open yet.",
      ended: "That offer has ended.",
      hidden: "That package is not available.",
      new_customers_only: "That package is for a first purchase only.",
      existing_customers_only: "That package is for returning customers.",
      expired: "That code has expired.",
      used_up: "That code has been used up.",
      already_used: "You have already used that code.",
      first_order_only: "That code is only for a first order.",
      currency_unavailable: "That package is not sold in your currency.",
      trial_used: "You have already used your free trial.",
      already_referred: "A referral code is already on your account.",
      self_referral: "You cannot use your own referral code.",
      not_pending: "That order is no longer pending.",
    },
  },
  ru: {
    title: "Кредиты",
    subtitle:
      "Кредиты оплачивают только работу ИИ. Правка таймлайна, просмотр превью и скачивание готового видео бесплатны.",
    plans: "Пакеты",
    promo: "Промокод",
    promoHint: "Применится к следующей покупке.",
    promoPlaceholder: "LAUNCH20",
    referral: "Реферальный код",
    referralHint: "Введите код друга до первой покупки.",
    apply: "Применить",
    history: "Заказы",
    ledger: "Движение кредитов",
    freeOps:
      "Бесплатно: создание проекта, загрузка видео, правка таймлайна, просмотр превью, восстановление версии и скачивание готового видео.",
    billingEvent:
      "Кредит списывается только когда видео обработано. Если обработка не удалась или вы отменили задачу, резерв снимается и ничего не списывается.",
    paymentsOff:
      "Платежи пока не подключены. Заказ сохраняется, студия проводит его вручную, карта не списывается.",
    orderSaved: "Заказ сохранён. Платежи ещё не подключены.",
    referralSaved: "Реферальный код сохранён. Награда придёт после первой оплаты.",
    cancelled: "Заказ отменён.",
    reasons: {
      unknown_plan: "Этот пакет больше недоступен.",
      unknown_code: "Такого кода нет.",
      inactive: "Пакет не продаётся.",
      not_started: "Пакет ещё не открыт.",
      ended: "Предложение завершено.",
      hidden: "Пакет недоступен.",
      new_customers_only: "Пакет только для первой покупки.",
      existing_customers_only: "Пакет для постоянных клиентов.",
      expired: "Срок действия кода истёк.",
      used_up: "Код исчерпан.",
      already_used: "Вы уже использовали этот код.",
      first_order_only: "Код только для первого заказа.",
      currency_unavailable: "Этот пакет не продаётся в вашей валюте.",
      trial_used: "Вы уже использовали пробное видео.",
      already_referred: "Реферальный код уже привязан к аккаунту.",
      self_referral: "Нельзя использовать свой реферальный код.",
      not_pending: "Заказ уже не ожидает оплаты.",
    },
  },
};

function BillingPage() {
  const { lang } = useI18n();
  const copy = COPY[lang] ?? COPY.en;
  const load = useServerFn(getBillingOverview);
  const createOrder = useServerFn(createTokenOrder);
  const cancelOrder = useServerFn(cancelOwnOrder);
  const applyReferral = useServerFn(applyReferralCode);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [promo, setPromo] = useState("");
  const [referral, setReferral] = useState("");

  // Prices are fetched for the language in view, so switching to Russian re-quotes the packages in
  // roubles instead of showing a converted or stale amount.
  const reload = useCallback(() => {
    setLoading(true);
    load({ data: { lang } })
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [load, lang]);

  useEffect(() => {
    reload();
  }, [reload]);

  const handleBuy = async (planCode) => {
    setBusy(planCode);
    try {
      const result = await createOrder({
        data: { planCode, promoCode: promo.trim() || undefined, lang },
      });
      if (!result.ok) {
        toast.error(copy.reasons[result.reason] ?? result.reason);
      } else {
        toast.success(copy.orderSaved);
        setPromo("");
        reload();
      }
    } catch (error) {
      toast.error(error?.message || copy.reasons.unknown_plan);
    } finally {
      setBusy("");
    }
  };

  const handleCancel = async (orderId) => {
    setBusy(orderId);
    try {
      const result = await cancelOrder({ data: { orderId } });
      if (result.ok) toast.success(copy.cancelled);
      reload();
    } catch (error) {
      toast.error(error?.message || copy.cancelled);
    } finally {
      setBusy("");
    }
  };

  const handleReferral = async () => {
    if (!referral.trim()) return;
    setBusy("referral");
    try {
      const result = await applyReferral({ data: { code: referral.trim() } });
      if (result.ok) {
        toast.success(copy.referralSaved);
        setReferral("");
        reload();
      } else {
        toast.error(copy.reasons[result.reason] ?? result.reason);
      }
    } catch (error) {
      toast.error(error?.message || copy.reasons.unknown_code);
    } finally {
      setBusy("");
    }
  };

  return (
    <AppShell active="/billing">
      <div className="rise">
        <h1 className="text-[26px] font-semibold tracking-[-0.01em]">{copy.title}</h1>
        <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-muted-foreground">{copy.subtitle}</p>

        {loading && !data ? (
          <div className="grid place-items-center py-20">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="mt-6 grid gap-7 lg:grid-cols-[1fr_300px]">
            <div className="space-y-7">
              <section>
                <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  {copy.plans}
                </h2>
                <PlanGrid plans={data?.plans ?? []} busy={busy} onBuy={handleBuy} />
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <div className="min-w-[180px] flex-1">
                    <label
                      htmlFor="promo"
                      className="mb-1 flex items-center gap-1 text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground"
                    >
                      <Ticket className="h-3 w-3" /> {copy.promo}
                    </label>
                    <Input
                      id="promo"
                      value={promo}
                      onChange={(event) => setPromo(event.target.value.toUpperCase())}
                      placeholder={copy.promoPlaceholder}
                      className="h-8 bg-white/[0.03] text-[12px] uppercase"
                    />
                  </div>
                  <p className="pb-1.5 text-[10.5px] text-muted-foreground/80">{copy.promoHint}</p>
                </div>
              </section>

              <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-3">
                <p className="text-[11px] leading-relaxed text-muted-foreground">{copy.freeOps}</p>
                <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground/80">{copy.billingEvent}</p>
                <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground/80">{copy.paymentsOff}</p>
              </section>

              <section>
                <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  {copy.history}
                </h2>
                <OrderList orders={data?.orders ?? []} busy={busy} onCancel={handleCancel} />
              </section>

              <section>
                <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  {copy.ledger}
                </h2>
                <LedgerTable transactions={data?.transactions ?? []} />
              </section>
            </div>

            <aside className="space-y-4">
              <BalanceCard
                account={data?.account}
                creditsPerVideo={data?.settings?.creditsPerVideo ?? 1}
              />

              <div className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <Gift className="h-3.5 w-3.5" />
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em]">{copy.referral}</p>
                </div>
                <div className="mt-2 flex gap-1.5">
                  <Input
                    value={referral}
                    onChange={(event) => setReferral(event.target.value.toUpperCase())}
                    placeholder="SAMARA-XXXXXX"
                    className="h-8 bg-white/[0.03] text-[11.5px] uppercase"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!referral.trim() || busy === "referral"}
                    onClick={handleReferral}
                  >
                    {busy === "referral" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : copy.apply}
                  </Button>
                </div>
                <p className="mt-1.5 text-[10.5px] leading-relaxed text-muted-foreground/80">{copy.referralHint}</p>
                {data?.account?.referredBy ? (
                  <p className="mt-1.5 text-[10.5px] text-muted-foreground mono-num">
                    {lang === "ru" ? "Приглашён по коду" : "Referred by"} {data.account.referredBy}
                  </p>
                ) : null}
              </div>

              {data?.referrals?.length ? (
                <div className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                    {lang === "ru" ? "Приглашённые" : "Invited"}
                  </p>
                  <ul className="mt-2 space-y-1.5">
                    {data.referrals.slice(0, 8).map((referralRow) => (
                      <li key={referralRow.id} className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate text-foreground/80">
                          {referralRow.invited_email || referralRow.invited_user_id}
                        </span>
                        <span className="shrink-0 text-[10px] text-muted-foreground">
                          {referralRow.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </aside>
          </div>
        )}
      </div>
    </AppShell>
  );
}