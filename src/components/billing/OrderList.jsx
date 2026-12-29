import { formatMoney } from "@/lib/commerce/pricing";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const COPY = {
  en: {
    empty: "No orders yet.",
    cancel: "Cancel",
    statuses: { draft: "Draft", pending: "Awaiting payment", paid: "Paid", failed: "Failed", cancelled: "Cancelled" },
    tokens: "tokens",
    awaiting: "Payments are not connected yet. An order stays here until payment is available.",
  },
  ru: {
    empty: "Заказов пока нет.",
    cancel: "Отменить",
    statuses: {
      draft: "Черновик",
      pending: "Ожидает оплаты",
      paid: "Оплачен",
      failed: "Ошибка",
      cancelled: "Отменён",
    },
    tokens: "токенов",
    awaiting: "Платежи ещё не подключены. Заказ остаётся здесь до подключения оплаты.",
  },
};

const TONE = {
  paid: "text-emerald-300",
  pending: "text-amber-200",
  failed: "text-red-300",
  cancelled: "text-muted-foreground",
  draft: "text-muted-foreground",
};

export default function OrderList({ orders = [], busy = "", onCancel }) {
  const { lang } = useI18n();
  const copy = COPY[lang] ?? COPY.en;

  if (!orders.length) {
    return <p className="py-6 text-center text-[11.5px] text-muted-foreground">{copy.empty}</p>;
  }

  return (
    <div className="space-y-2">
      <ul className="space-y-1.5">
        {orders.map((order) => (
          <li
            key={order.id}
            className="flex flex-wrap items-center gap-2 rounded border hairline bg-white/[0.02] px-2.5 py-2"
          >
            <span className="min-w-0 flex-1 truncate text-[11.5px]">
              {order.plan_name || order.plan_code} · {order.tokens} {copy.tokens}
              {order.bonus_tokens ? ` +${order.bonus_tokens}` : ""}
            </span>
            <span className="text-[11px] text-muted-foreground mono-num">
              {formatMoney(order.total_cents, order.currency || "EUR", lang)}
            </span>
            <span className={cn("text-[10.5px]", TONE[order.status] ?? "text-muted-foreground")}>
              {copy.statuses[order.status] ?? order.status}
            </span>
            {order.status === "pending" ? (
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => onCancel(order.id)}
                className="text-[10.5px] text-muted-foreground hover:text-red-300"
              >
                {copy.cancel}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="text-[10.5px] leading-relaxed text-muted-foreground/80">{copy.awaiting}</p>
    </div>
  );
}