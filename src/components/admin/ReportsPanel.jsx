import { formatMoney } from "@/lib/commerce/pricing";
import { useI18n } from "@/lib/i18n";

const COPY = {
  en: {
    promos: "Promo redemptions",
    promoEmpty: "No promo codes yet.",
    code: "Code",
    uses: "Uses",
    applied: "Applied",
    used: "Used",
    rejected: "Rejected",
    discount: "Discount",
    remaining: "Left",
    unlimited: "unlimited",
    referrals: "Referral rewards",
    total: "Invites",
    pending: "Pending",
    qualified: "Qualified",
    rewarded: "Rewarded",
    credits: "Credits paid",
    invitedEmpty: "No referrals yet.",
  },
  ru: {
    promos: "Погашения промокодов",
    promoEmpty: "Промокодов пока нет.",
    code: "Код",
    uses: "Использован",
    applied: "Заявлен",
    used: "Применён",
    rejected: "Отклонён",
    discount: "Скидка",
    remaining: "Остаток",
    unlimited: "без лимита",
    referrals: "Реферальные награды",
    total: "Приглашений",
    pending: "Ожидают",
    qualified: "Квалифицированы",
    rewarded: "Награждены",
    credits: "Кредитов выплачено",
    invitedEmpty: "Приглашений пока нет.",
  },
};

export default function ReportsPanel({ promoReport = [], referralReport, currency = "EUR" }) {
  const { lang } = useI18n();
  const copy = COPY[lang] ?? COPY.en;
  const referrals = referralReport ?? {};

  return (
    <div className="space-y-5">
      <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {copy.promos}
        </h2>

        {promoReport.length ? (
          <div className="mt-2 overflow-x-auto scroll-thin">
            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr className="border-b hairline text-left text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">
                  <th className="py-1.5 pr-2 font-medium">{copy.code}</th>
                  <th className="py-1.5 pr-2 text-right font-medium">{copy.uses}</th>
                  <th className="py-1.5 pr-2 text-right font-medium">{copy.applied}</th>
                  <th className="py-1.5 pr-2 text-right font-medium">{copy.used}</th>
                  <th className="py-1.5 pr-2 text-right font-medium">{copy.rejected}</th>
                  <th className="py-1.5 pr-2 text-right font-medium">{copy.discount}</th>
                  <th className="py-1.5 text-right font-medium">{copy.remaining}</th>
                </tr>
              </thead>
              <tbody>
                {promoReport.map((row) => (
                  <tr key={row.id ?? row.code} className="border-b border-white/5 last:border-0">
                    <td className="py-1.5 pr-2 mono-num">{row.code}</td>
                    <td className="py-1.5 pr-2 text-right mono-num">{row.uses}</td>
                    <td className="py-1.5 pr-2 text-right mono-num">{row.applied}</td>
                    <td className="py-1.5 pr-2 text-right mono-num">{row.used}</td>
                    <td className="py-1.5 pr-2 text-right mono-num">{row.rejected}</td>
                    <td className="py-1.5 pr-2 text-right mono-num">
                      {formatMoney(row.discount_cents, currency, lang)}
                    </td>
                    <td className="py-1.5 text-right mono-num">
                      {row.remaining === null ? copy.unlimited : row.remaining}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-2 text-[11.5px] text-muted-foreground">{copy.promoEmpty}</p>
        )}
      </section>

      <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {copy.referrals}
        </h2>

        <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {[
            ["total", referrals.total ?? 0],
            ["pending", referrals.pending ?? 0],
            ["qualified", referrals.qualified ?? 0],
            ["rewarded", referrals.rewarded ?? 0],
            ["credits", referrals.credits_rewarded ?? 0],
          ].map(([key, value]) => (
            <div key={key} className="rounded border hairline bg-white/[0.02] px-2 py-1.5">
              <dt className="text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">{copy[key]}</dt>
              <dd className="mt-0.5 text-[14px] font-medium mono-num">{value}</dd>
            </div>
          ))}
        </dl>

        {referrals.rows?.length ? (
          <ul className="mt-2 space-y-1">
            {referrals.rows.slice(0, 10).map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-2 text-[10.5px]">
                <span className="min-w-0 flex-1 truncate text-muted-foreground">
                  {row.code} · {row.invited_email || "—"}
                </span>
                <span className="shrink-0 text-foreground/80">{row.status}</span>
                <span className="shrink-0 text-muted-foreground mono-num">{row.reward_tokens ?? 0}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-[11.5px] text-muted-foreground">{copy.invitedEmpty}</p>
        )}
      </section>
    </div>
  );
}