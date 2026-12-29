import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const COPY = {
  en: {
    customer: "Customer",
    status: "Status",
    registered: "Registered",
    language: "Lang",
    projects: "Projects",
    jobs: "Jobs",
    failed: "Failed",
    balance: "Balance",
    spent: "Spent",
    activity: "Last activity",
    empty: "No customers match that search.",
    active: "Active",
    suspended: "Suspended",
    closed: "Closed",
  },
  ru: {
    customer: "Клиент",
    status: "Статус",
    registered: "Регистрация",
    language: "Яз.",
    projects: "Проекты",
    jobs: "Задачи",
    failed: "Ошибки",
    balance: "Баланс",
    spent: "Потрачено",
    activity: "Активность",
    empty: "По этому запросу клиентов нет.",
    active: "Активен",
    suspended: "Приостановлен",
    closed: "Закрыт",
  },
};

const TONES = {
  active: "border-emerald-500/40 text-emerald-300",
  suspended: "border-amber-500/40 text-amber-300",
  closed: "border-white/15 text-muted-foreground",
};

function date(value, lang) {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleDateString(lang === "ru" ? "ru-RU" : "en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export default function CustomerTable({ rows = [] }) {
  const { lang } = useI18n();
  const copy = COPY[lang] ?? COPY.en;

  if (!rows.length) {
    return <p className="py-10 text-center text-[12px] text-muted-foreground">{copy.empty}</p>;
  }

  return (
    <div className="overflow-x-auto rounded-lg border hairline">
      <table className="w-full min-w-[880px] border-collapse text-left">
        <thead>
          <tr className="border-b hairline text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
            <th className="px-3 py-2 font-medium">{copy.customer}</th>
            <th className="px-3 py-2 font-medium">{copy.status}</th>
            <th className="px-3 py-2 font-medium">{copy.registered}</th>
            <th className="px-3 py-2 font-medium">{copy.language}</th>
            <th className="px-3 py-2 text-right font-medium">{copy.projects}</th>
            <th className="px-3 py-2 text-right font-medium">{copy.jobs}</th>
            <th className="px-3 py-2 text-right font-medium">{copy.failed}</th>
            <th className="px-3 py-2 text-right font-medium">{copy.balance}</th>
            <th className="px-3 py-2 text-right font-medium">{copy.spent}</th>
            <th className="px-3 py-2 font-medium">{copy.activity}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b hairline last:border-0 hover:bg-white/[0.03]">
              <td className="max-w-[240px] px-3 py-2">
                <Link
                  to="/customers/$customerId"
                  params={{ customerId: row.id }}
                  className="block truncate text-[12.5px] text-foreground hover:text-primary"
                  title={row.email}
                >
                  {row.email || row.id}
                </Link>
                <span className="block truncate text-[10.5px] text-muted-foreground">
                  {row.full_name || row.id.slice(0, 8)}
                </span>
              </td>
              <td className="px-3 py-2">
                <span
                  className={cn(
                    "inline-flex rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em]",
                    TONES[row.status] ?? TONES.closed,
                  )}
                >
                  {copy[row.status] ?? row.status}
                </span>
              </td>
              <td className="whitespace-nowrap px-3 py-2 text-[11.5px] text-muted-foreground">
                {date(row.registered, lang)}
              </td>
              <td className="px-3 py-2 text-[11px] uppercase text-muted-foreground">{row.language}</td>
              <td className="px-3 py-2 text-right text-[12px] mono-num">{row.projects}</td>
              <td className="px-3 py-2 text-right text-[12px] mono-num">{row.jobs}</td>
              <td className="px-3 py-2 text-right text-[12px] mono-num">{row.failed_jobs}</td>
              <td className="px-3 py-2 text-right text-[12px] mono-num">{row.balance}</td>
              <td className="px-3 py-2 text-right text-[12px] mono-num">{row.spent}</td>
              <td className="whitespace-nowrap px-3 py-2 text-[11.5px] text-muted-foreground">
                {date(row.last_activity, lang)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}