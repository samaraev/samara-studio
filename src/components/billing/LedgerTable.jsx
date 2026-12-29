import { useI18n } from "@/lib/i18n";

const COPY = {
  en: {
    title: "Token activity",
    empty: "No token movements yet.",
    when: "Date",
    what: "Movement",
    tokens: "Tokens",
    balance: "Balance",
    kinds: {
      purchase: "Purchase",
      spend: "Video edit",
      refund: "Refund",
      admin_credit: "Operator credit",
      admin_debit: "Operator debit",
      promo_bonus: "Promo bonus",
      referral_reward: "Referral reward",
      signup_bonus: "Welcome bonus",
    },
  },
  ru: {
    title: "Движение токенов",
    empty: "Пока нет операций с токенами.",
    when: "Дата",
    what: "Операция",
    tokens: "Токены",
    balance: "Баланс",
    kinds: {
      purchase: "Покупка",
      spend: "Монтаж видео",
      refund: "Возврат",
      admin_credit: "Начисление оператором",
      admin_debit: "Списание оператором",
      promo_bonus: "Бонус по промокоду",
      referral_reward: "Награда за реферала",
      signup_bonus: "Приветственный бонус",
    },
  },
};

export default function LedgerTable({ transactions = [] }) {
  const { lang } = useI18n();
  const copy = COPY[lang] ?? COPY.en;

  if (!transactions.length) {
    return <p className="py-6 text-center text-[11.5px] text-muted-foreground">{copy.empty}</p>;
  }

  return (
    <div className="overflow-x-auto scroll-thin">
      <table className="w-full border-collapse text-[11.5px]">
        <thead>
          <tr className="border-b hairline text-left text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            <th className="py-1.5 pr-3 font-medium">{copy.when}</th>
            <th className="py-1.5 pr-3 font-medium">{copy.what}</th>
            <th className="py-1.5 pr-3 text-right font-medium">{copy.tokens}</th>
            <th className="py-1.5 text-right font-medium">{copy.balance}</th>
          </tr>
        </thead>
        <tbody>
          {transactions.map((tx) => (
            <tr key={tx.id} className="border-b border-white/5 last:border-0">
              <td className="py-1.5 pr-3 text-muted-foreground mono-num">
                {tx.created_date
                  ? new Date(tx.created_date).toLocaleDateString(lang === "ru" ? "ru-RU" : "en-GB", {
                      day: "2-digit",
                      month: "short",
                    })
                  : "—"}
              </td>
              <td className="py-1.5 pr-3">
                <span>{copy.kinds[tx.kind] ?? tx.kind}</span>
                {tx.note ? <span className="ml-1 text-[10.5px] text-muted-foreground">· {tx.note}</span> : null}
              </td>
              <td
                className={
                  Number(tx.tokens) >= 0
                    ? "py-1.5 pr-3 text-right text-emerald-300/90 mono-num"
                    : "py-1.5 pr-3 text-right text-amber-200/90 mono-num"
                }
              >
                {Number(tx.tokens) >= 0 ? "+" : ""}
                {tx.tokens}
              </td>
              <td className="py-1.5 text-right text-muted-foreground mono-num">{tx.balance_after ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}