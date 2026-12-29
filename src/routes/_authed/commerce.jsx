import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { requireOperatorRoute } from "@/lib/adminGuard";
import { toast } from "sonner";
import { Loader2, ShieldAlert } from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import SettingsForm from "@/components/admin/SettingsForm";
import PlanEditor from "@/components/admin/PlanEditor";
import PromoEditor from "@/components/admin/PromoEditor";
import OrderTable from "@/components/admin/OrderTable";
import CreditsSummary from "@/components/admin/CreditsSummary";
import ReportsPanel from "@/components/admin/ReportsPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  getAdminCommerce,
  grantTokens,
  reconcileCredits,
  savePlatformSettings,
  savePricingPlan,
  savePromoCode,
  settleTestOrder,
} from "@/lib/admin-fns";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authed/commerce")({
  beforeLoad: requireOperatorRoute,
  head: () => ({ meta: [{ title: "Commerce — Samara Studio" }] }),
  component: CommercePage,
});

const COPY = {
  en: {
    title: "Commerce",
    subtitle:
      "Prices, bundles, promo codes, token grants and orders. Nothing here charges a card: no payment provider is connected.",
    denied: "Only the workspace operator can open commerce.",
    credit: "Credit tokens",
    creditHint: "Customer id from the accounts list below.",
    amount: "Tokens (negative to debit)",
    note: "Reason",
    apply: "Apply",
    accounts: "Token accounts",
    audit: "Audit trail",
    noAudit: "No operator actions recorded yet.",
    saved: "Saved.",
    settled: "Order settled in test mode.",
    credited: "Tokens posted.",
  },
  ru: {
    title: "Коммерция",
    subtitle:
      "Цены, наборы, промокоды, начисления токенов и заказы. Здесь ничего не списывает карту: платёжный провайдер не подключён.",
    denied: "Коммерция доступна только оператору.",
    credit: "Начислить токены",
    creditHint: "Идентификатор клиента из списка ниже.",
    amount: "Токены (минус для списания)",
    note: "Причина",
    apply: "Применить",
    accounts: "Счета токенов",
    audit: "Журнал действий",
    noAudit: "Действий оператора пока нет.",
    saved: "Сохранено.",
    settled: "Заказ проведён в тестовом режиме.",
    credited: "Токены записаны.",
  },
};

function CommercePage() {
  const { lang } = useI18n();
  const copy = COPY[lang] ?? COPY.en;
  const load = useServerFn(getAdminCommerce);
  const saveSettings = useServerFn(savePlatformSettings);
  const savePlan = useServerFn(savePricingPlan);
  const savePromo = useServerFn(savePromoCode);
  const credit = useServerFn(grantTokens);
  const settle = useServerFn(settleTestOrder);
  const reconcile = useServerFn(reconcileCredits);

  const [data, setData] = useState(null);
  const [reconciled, setReconciled] = useState(null);
  const [loading, setLoading] = useState(true);
  const [denied, setDenied] = useState(false);
  const [busy, setBusy] = useState("");
  const [form, setForm] = useState({ userId: "", tokens: "", note: "" });

  const reload = useCallback(() => {
    setLoading(true);
    load()
      .then((result) => {
        setData(result);
        setDenied(false);
      })
      .catch(() => setDenied(true))
      .finally(() => setLoading(false));
  }, [load]);

  useEffect(() => {
    reload();
  }, [reload]);

  const handleSettings = async (patch) => {
    setBusy("settings");
    try {
      await saveSettings({ data: patch });
      toast.success(copy.saved);
      reload();
    } catch (error) {
      toast.error(error?.message || copy.saved);
    } finally {
      setBusy("");
    }
  };

  const handlePlan = async (payload) => {
    setBusy("plan");
    try {
      await savePlan({ data: payload });
      toast.success(copy.saved);
      reload();
    } catch (error) {
      toast.error(error?.message || copy.saved);
    } finally {
      setBusy("");
    }
  };

  const handlePromo = async (payload) => {
    setBusy("promo");
    try {
      await savePromo({ data: payload });
      toast.success(copy.saved);
      reload();
    } catch (error) {
      toast.error(error?.message || copy.saved);
    } finally {
      setBusy("");
    }
  };

  const handleSettle = async (orderId) => {
    setBusy(orderId);
    try {
      const result = await settle({ data: { orderId } });
      if (result.ok) toast.success(copy.settled);
      reload();
    } catch (error) {
      toast.error(error?.message || copy.settled);
    } finally {
      setBusy("");
    }
  };

  const handleReconcile = async () => {
    setBusy("reconcile");
    try {
      const summary = await reconcile();
      setReconciled(summary);
      toast.success(copy.saved);
      reload();
    } catch (error) {
      toast.error(error?.message || copy.saved);
    } finally {
      setBusy("");
    }
  };

  const handleCredit = async () => {
    const tokens = Math.round(Number(form.tokens));
    if (!form.userId.trim() || !Number.isFinite(tokens) || !tokens) return;
    setBusy("credit");
    try {
      const result = await credit({
        data: { userId: form.userId.trim(), tokens, note: form.note.trim() || undefined },
      });
      if (result.ok) {
        toast.success(copy.credited);
        setForm({ userId: "", tokens: "", note: "" });
        reload();
      } else {
        toast.error(result.reason);
      }
    } catch (error) {
      toast.error(error?.message || copy.credited);
    } finally {
      setBusy("");
    }
  };

  if (denied) {
    return (
      <AppShell active="/commerce">
        <div className="py-20 text-center">
          <ShieldAlert className="mx-auto h-5 w-5 text-muted-foreground" />
          <p className="mt-2 text-[13px] font-medium">{copy.denied}</p>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell active="/commerce">
      <div className="rise">
        <h1 className="text-[26px] font-semibold tracking-[-0.01em]">{copy.title}</h1>
        <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">{copy.subtitle}</p>

        {loading && !data ? (
          <div className="grid place-items-center py-20">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="mt-6 grid gap-5 lg:grid-cols-2">
            <div className="space-y-5">
              <SettingsForm settings={data?.settings} busy={busy === "settings"} onSave={handleSettings} />
              <CreditsSummary
                credits={data?.credits}
                reconciled={reconciled ?? data?.reconciled}
                busy={busy === "reconcile"}
                onReconcile={handleReconcile}
              />
              <PlanEditor plans={data?.plans ?? []} busy={busy === "plan"} onSave={handlePlan} />
              <PromoEditor promos={data?.promos ?? []} busy={busy === "promo"} onSave={handlePromo} />
            </div>

            <div className="space-y-5">
              <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  {copy.credit}
                </h2>
                <div className="mt-2 grid gap-2">
                  <Input
                    value={form.userId}
                    onChange={(event) => setForm((current) => ({ ...current, userId: event.target.value }))}
                    placeholder={copy.creditHint}
                    className="h-8 bg-white/[0.03] text-[12px] mono-num"
                  />
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Input
                      value={form.tokens}
                      onChange={(event) => setForm((current) => ({ ...current, tokens: event.target.value }))}
                      placeholder={copy.amount}
                      className="h-8 bg-white/[0.03] text-[12px] mono-num"
                    />
                    <Input
                      value={form.note}
                      onChange={(event) => setForm((current) => ({ ...current, note: event.target.value }))}
                      placeholder={copy.note}
                      className="h-8 bg-white/[0.03] text-[12px]"
                    />
                  </div>
                  <Button size="sm" className="w-fit gap-1.5" onClick={handleCredit} disabled={busy === "credit"}>
                    {busy === "credit" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                    {copy.apply}
                  </Button>
                </div>

                {data?.accounts?.length ? (
                  <ul className="mt-3 max-h-40 space-y-1 overflow-y-auto scroll-thin">
                    {data.accounts.map((account) => (
                      <li
                        key={account.id}
                        className="flex items-center justify-between gap-2 rounded border hairline bg-white/[0.02] px-2 py-1 text-[10.5px]"
                      >
                        <button
                          type="button"
                          onClick={() => setForm((current) => ({ ...current, userId: account.user_id }))}
                          className="min-w-0 flex-1 truncate text-left text-muted-foreground hover:text-foreground"
                        >
                          {account.email || account.user_id}
                        </button>
                        <span className="shrink-0 text-foreground/80 mono-num">{account.balance ?? 0}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>

              <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
                <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  {lang === "ru" ? "Заказы" : "Orders"}
                </h2>
                <OrderTable orders={data?.orders ?? []} busy={busy} onSettle={handleSettle} />
              </section>

              <ReportsPanel
                promoReport={data?.promoReport ?? []}
                referralReport={data?.referralReport}
                currency={data?.currency ?? "EUR"}
              />

              <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
                <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  {copy.audit}
                </h2>
                {data?.audit?.length ? (
                  <ul className="space-y-1">
                    {data.audit.slice(0, 20).map((entry) => (
                      <li key={entry.id} className="flex flex-wrap items-baseline gap-1.5 text-[10.5px]">
                        <span className="text-foreground/80">{entry.action}</span>
                        <span className="min-w-0 flex-1 truncate text-muted-foreground">{entry.summary}</span>
                        <span className="text-muted-foreground/70 mono-num">
                          {entry.created_date
                            ? new Date(entry.created_date).toLocaleString(lang === "ru" ? "ru-RU" : "en-GB", {
                                day: "2-digit",
                                month: "short",
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : "—"}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[11.5px] text-muted-foreground">{copy.noAudit}</p>
                )}
              </section>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}