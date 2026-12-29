import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Loader2 } from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import CustomerActions from "@/components/admin/CustomerActions";
import { requireOwnerRoute } from "@/lib/adminGuard";
import { getCustomerDetail } from "@/lib/admin-customers-fns";
import { formatMoney } from "@/lib/commerce/pricing";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/customers_/$customerId")({
  beforeLoad: requireOwnerRoute,
  head: () => ({ meta: [{ title: "Customer — Samara Studio" }] }),
  component: CustomerDetailPage,
});

const COPY = {
  en: {
    back: "All customers",
    missing: "Customer not found",
    wallet: "Wallet",
    available: "Available",
    reserved: "Reserved",
    purchased: "Purchased",
    spent: "Spent",
    projects: "Projects",
    jobs: "Processing history",
    ledger: "Credit ledger",
    orders: "Orders",
    cases: "Support history",
    audit: "Account activity",
    none: "Nothing recorded.",
    registered: "Registered",
    language: "Language",
    status: "Status",
  },
  ru: {
    back: "Все клиенты",
    missing: "Клиент не найден",
    wallet: "Кошелёк",
    available: "Доступно",
    reserved: "В резерве",
    purchased: "Куплено",
    spent: "Потрачено",
    projects: "Проекты",
    jobs: "История обработки",
    ledger: "История кредитов",
    orders: "Заказы",
    cases: "История обращений",
    audit: "Активность аккаунта",
    none: "Записей нет.",
    registered: "Регистрация",
    language: "Язык",
    status: "Статус",
  },
};

function when(value, lang) {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleString(lang === "ru" ? "ru-RU" : "en-GB", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "UTC",
  });
}

function Block({ title, children }) {
  return (
    <section className="rounded-lg border hairline bg-card p-4">
      <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {title}
      </h2>
      <div className="mt-2.5">{children}</div>
    </section>
  );
}

function Empty({ children }) {
  return <p className="text-[11.5px] text-muted-foreground">{children}</p>;
}

function CustomerDetailPage() {
  const { customerId } = Route.useParams();
  const { lang } = useI18n();
  const copy = COPY[lang] ?? COPY.en;
  const load = useServerFn(getCustomerDetail);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(() => {
    setLoading(true);
    load({ data: { userId: customerId } })
      .then((result) => setData(result))
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [customerId, load]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  if (loading && !data) {
    return (
      <AppShell active="/customers">
        <div className="grid place-items-center py-20">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      </AppShell>
    );
  }

  if (!data) {
    return (
      <AppShell active="/customers">
        <div className="mx-auto max-w-md py-16 text-center">
          <p className="text-[13px] font-medium">{copy.missing}</p>
          <Link to="/customers" className="mt-3 inline-block text-[12px] text-primary hover:underline">
            {copy.back}
          </Link>
        </div>
      </AppShell>
    );
  }

  const { customer, wallet } = data;

  return (
    <AppShell active="/customers">
      <div className="rise mx-auto w-full max-w-5xl">
        <Link
          to="/customers"
          className="inline-flex items-center gap-1.5 text-[11.5px] text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {copy.back}
        </Link>

        <div className="mt-3 rounded-lg border hairline bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <h1 className="truncate text-[20px] font-semibold">{customer.email || customer.id}</h1>
              <p className="mt-0.5 text-[11.5px] text-muted-foreground">
                {customer.full_name || "—"} · {customer.id}
              </p>
            </div>
            <span
              className={cn(
                "rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em]",
                customer.status === "active"
                  ? "border-emerald-500/40 text-emerald-300"
                  : customer.status === "suspended"
                    ? "border-amber-500/40 text-amber-300"
                    : "border-white/15 text-muted-foreground",
              )}
            >
              {customer.status}
            </span>
          </div>
          <dl className="mt-3 grid gap-2 text-[11.5px] sm:grid-cols-3">
            <div>
              <dt className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">{copy.registered}</dt>
              <dd>{when(customer.registered, lang)}</dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">{copy.language}</dt>
              <dd className="uppercase">{customer.language}</dd>
            </div>
            <div>
              <dt className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">{copy.status}</dt>
              <dd className="capitalize">{customer.status}</dd>
            </div>
          </dl>
        </div>

        <div className="mt-4">
          <CustomerActions customer={customer} onChanged={refresh} />
        </div>

        <div className="mt-4">
          <Block title={copy.wallet}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                [copy.available, wallet.available],
                [copy.reserved, wallet.reserved],
                [copy.purchased, wallet.lifetime_purchased],
                [copy.spent, wallet.lifetime_spent],
              ].map(([label, value]) => (
                <div key={label}>
                  <p className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">{label}</p>
                  <p className="text-[16px] font-medium mono-num">{value}</p>
                </div>
              ))}
            </div>
          </Block>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Block title={`${copy.projects} (${data.projects.length})`}>
            {data.projects.length === 0 ? (
              <Empty>{copy.none}</Empty>
            ) : (
              <ul className="max-h-64 space-y-1.5 overflow-y-auto scroll-thin">
                {data.projects.map((project) => (
                  <li key={project.id} className="flex items-center justify-between gap-2 text-[12px]">
                    <Link
                      to="/projects/$projectId"
                      params={{ projectId: project.id }}
                      className="truncate text-foreground hover:text-primary"
                    >
                      {project.name}
                    </Link>
                    <span className="shrink-0 text-[10.5px] text-muted-foreground">{project.status}</span>
                  </li>
                ))}
              </ul>
            )}
          </Block>

          <Block title={`${copy.jobs} (${data.jobs.length})`}>
            {data.jobs.length === 0 ? (
              <Empty>{copy.none}</Empty>
            ) : (
              <ul className="max-h-64 space-y-1.5 overflow-y-auto scroll-thin">
                {data.jobs.map((job) => (
                  <li key={job.id} className="text-[12px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-foreground">
                        {job.kind} · {job.project_id.slice(0, 8)}
                      </span>
                      <span
                        className={cn(
                          "shrink-0 text-[10.5px]",
                          job.status === "failed" ? "text-destructive" : "text-muted-foreground",
                        )}
                      >
                        {job.status}
                      </span>
                    </div>
                    {job.error && (
                      <p className="truncate text-[10.5px] text-destructive/90" title={job.error}>
                        {job.error}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Block>

          <Block title={`${copy.ledger} (${data.transactions.length})`}>
            {data.transactions.length === 0 ? (
              <Empty>{copy.none}</Empty>
            ) : (
              <ul className="max-h-64 space-y-1.5 overflow-y-auto scroll-thin">
                {data.transactions.map((entry) => (
                  <li key={entry.id} className="flex items-baseline justify-between gap-2 text-[12px]">
                    <span className="truncate">
                      <span className="text-foreground">{entry.kind}</span>
                      <span className="ml-1.5 text-[10.5px] text-muted-foreground">
                        {entry.note || ""}
                      </span>
                    </span>
                    <span className="shrink-0 mono-num text-[11.5px]">{entry.tokens}</span>
                  </li>
                ))}
              </ul>
            )}
          </Block>

          <Block title={`${copy.orders} (${data.orders.length})`}>
            {data.orders.length === 0 ? (
              <Empty>{copy.none}</Empty>
            ) : (
              <ul className="max-h-64 space-y-1.5 overflow-y-auto scroll-thin">
                {data.orders.map((order) => (
                  <li key={order.id} className="flex items-baseline justify-between gap-2 text-[12px]">
                    <span className="truncate">
                      {order.plan_name || order.plan_code || order.id.slice(0, 8)}
                      <span className="ml-1.5 text-[10.5px] text-muted-foreground">{order.status}</span>
                    </span>
                    <span className="shrink-0 mono-num text-[11.5px]">
                      {formatMoney(order.total_cents ?? 0, order.currency ?? wallet.currency, lang)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Block>

          <Block title={`${copy.cases} (${data.cases.length})`}>
            {data.cases.length === 0 ? (
              <Empty>{copy.none}</Empty>
            ) : (
              <ul className="max-h-64 space-y-1.5 overflow-y-auto scroll-thin">
                {data.cases.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-2 text-[12px]">
                    <Link
                      to="/support/$caseId"
                      params={{ caseId: item.id }}
                      className="truncate text-foreground hover:text-primary"
                    >
                      {item.subject}
                    </Link>
                    <span className="shrink-0 text-[10.5px] text-muted-foreground">{item.status}</span>
                  </li>
                ))}
              </ul>
            )}
          </Block>

          <Block title={`${copy.audit} (${data.audit.length})`}>
            {data.audit.length === 0 ? (
              <Empty>{copy.none}</Empty>
            ) : (
              <ul className="max-h-64 space-y-1.5 overflow-y-auto scroll-thin">
                {data.audit.map((entry) => (
                  <li key={entry.id} className="text-[11.5px]">
                    <span className="text-foreground">{entry.action}</span>
                    <span className="ml-1.5 text-muted-foreground">{entry.summary}</span>
                    <span className="ml-1.5 text-[10px] text-muted-foreground/70">
                      {when(entry.created_date, lang)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Block>
        </div>
      </div>
    </AppShell>
  );
}