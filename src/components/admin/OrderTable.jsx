import { formatMoney } from "@/lib/commerce/pricing";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const COPY = {
  en: {
    title: "Orders",
    empty: "No orders yet.",
    settle: "Settle (test)",
    customer: "Customer",
    statuses: { draft: "Draft", pending: "Pending", paid: "Paid", failed: "Failed", cancelled: "Cancelled" },
    note: "Settling credits tokens in test mode only. No money moves and no card is charged.",
  },
  ru: {
    title: "Заказы",
    empty: "Заказов пока нет.",
    settle: "Провести (тест)",
    customer: "Клиент",
    statuses: {
      draft: "Черновик",
      pending: "Ожидает",
      paid: "Оплачен",
      failed: "Ошибка",
      cancelled: "Отменён",
    },
    note: "Проведение начисляет токены только в тестовом режиме. Деньги не двигаются, карта не списывается.",
  },
};

const TONE = {
  paid: "text-emerald-300/90",
  pending: "text-amber-200/90",
  failed: "text-red-300/90",
  cancelled: "text-muted-foreground",
  draft: "text-muted-foreground",
};

export default function OrderTable({ orders = [], busy = "", onSettle }) {
  const { lang } = useI18n();
  const copy = COPY[lang] ?? COPY.en;

  if (!orders.length) {
    return <p className="py-5 text-center text-[11.5px] text-muted-foreground">{copy.empty}</p>;
  }

  return (
    <div>
      <ul className="space-y-1.5">
        {orders.map((order) => (
          <li
            key={order.id}
            className="flex flex-wrap items-center gap-2 rounded border hairline bg-white/[0.02] px-2.5 py-1.5 text-[11px]"
          >
            <span className="min-w-0 flex-1 truncate">
              <span className="text-foreground/85">{order.plan_name || order.plan_code}</span>
              <span className="ml-1 text-muted-foreground">· {order.email || copy.customer}</span>
            </span>
            <span className="text-muted-foreground mono-num">
              {order.tokens}
              {order.bonus_tokens ? ` +${order.bonus_tokens}` : ""}
            </span>
            <span className="text-muted-foreground mono-num">
              {formatMoney(order.total_cents, order.currency || "EUR", lang)}
            </span>
            <span className={cn("text-[10.5px]", TONE[order.status] ?? "text-muted-foreground")}>
              {copy.statuses[order.status] ?? order.status}
            </span>
            {order.status === "pending" ? (
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => onSettle(order.id)}
                className="text-[10.5px] text-primary hover:underline"
              >
                {busy === order.id ? "…" : copy.settle}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground/80">{copy.note}</p>
    </div>
  );
}