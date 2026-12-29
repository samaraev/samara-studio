import { formatMoney } from "@/lib/commerce/pricing";
import { formatBytes } from "@/lib/storage/limits";
import { useI18n } from "@/lib/i18n";

const COPY = {
  en: {
    customers: "Customers",
    total: "Total",
    new30: "New in 30 days",
    active: "Active in 30 days",
    suspended: "Suspended",
    projects: "Projects",
    drafts: "Drafts",
    processing: "Processing",
    delivered: "Delivered",
    failed: "Failed",
    downloads: "Downloads",
    jobs: "Jobs",
    completed: "Completed",
    queued: "Queued",
    running: "Running",
    average: "Average processing",
    minutes: "min",
    commerce: "Commerce",
    revenue: "Revenue (settled)",
    orders: "Orders",
    paid: "Paid orders",
    pending: "Awaiting payment",
    tokensIn: "Credits purchased",
    tokensOut: "Credits spent",
    tokensHeld: "Credits held",
    tokensBack: "Credits refunded",
    promo: "Promo redemptions",
    referrals: "Referrals",
    referralsPaid: "Referrals rewarded",
    storage: "Storage",
    files: "Files",
    bytes: "Media stored",
    machines: "Processing machines",
    online: "online",
    offline: "offline",
    never: "never seen",
    noMachines: "No machine has contacted the backend yet.",
    errors: "Latest operational errors",
    noErrors: "No failed jobs recorded.",
    capped: "Counts are capped at the first 500 records.",
    measured: "Every figure is read from the database. Nothing here is estimated.",
  },
  ru: {
    customers: "Клиенты",
    total: "Всего",
    new30: "Новые за 30 дней",
    active: "Активные за 30 дней",
    suspended: "Приостановлены",
    projects: "Проекты",
    drafts: "Черновики",
    processing: "В обработке",
    delivered: "Доставлено",
    failed: "Ошибки",
    downloads: "Скачивания",
    jobs: "Задачи",
    completed: "Завершено",
    queued: "В очереди",
    running: "Выполняются",
    average: "Средняя обработка",
    minutes: "мин",
    commerce: "Коммерция",
    revenue: "Выручка (оплачено)",
    orders: "Заказы",
    paid: "Оплаченные заказы",
    pending: "Ждут оплаты",
    tokensIn: "Куплено кредитов",
    tokensOut: "Израсходовано кредитов",
    tokensHeld: "В резерве",
    tokensBack: "Возвращено кредитов",
    promo: "Промокоды использованы",
    referrals: "Рефералы",
    referralsPaid: "Рефералы вознаграждены",
    storage: "Хранилище",
    files: "Файлы",
    bytes: "Медиа в хранилище",
    machines: "Машины обработки",
    online: "на связи",
    offline: "не в сети",
    never: "ещё не выходила на связь",
    noMachines: "Машина ещё не обращалась к бэкенду.",
    errors: "Последние операционные ошибки",
    noErrors: "Неудачных задач нет.",
    capped: "Счётчики ограничены первыми 500 записями.",
    measured: "Каждая цифра берётся из базы данных. Ничего не оценивается.",
  },
};

function Stat({ label, value }) {
  return (
    <div className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-3">
      <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{label}</p>
      <p className="mt-1 text-[20px] font-semibold leading-none mono-num">{value}</p>
    </div>
  );
}

function when(value, lang) {
  if (!value) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleString(lang === "ru" ? "ru-RU" : "en-GB", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "UTC",
  });
}

export default function InsightGrid({ insights }) {
  const { lang } = useI18n();
  const copy = COPY[lang] ?? COPY.en;
  if (!insights) return null;

  const { customers, projects, jobs, commerce, storage, machines = [], errors = [] } = insights;
  const currency = commerce?.currency ?? "EUR";
  const revenueByCurrency = commerce?.revenueByCurrency ?? {};

  const groups = [
    {
      title: copy.customers,
      items: [
        [copy.total, customers.total],
        [copy.new30, customers.new30],
        [copy.active, customers.active ?? 0],
        [copy.suspended, customers.suspended ?? 0],
        [copy.orders, commerce.orders],
        [copy.paid, commerce.paidOrders],
        [copy.pending, commerce.pendingOrders ?? 0],
      ],
    },
    {
      title: copy.projects,
      items: [
        [copy.total, projects.total],
        [copy.processing, projects.processing],
        [copy.delivered, projects.delivered],
        [copy.failed, projects.failed],
        [copy.downloads, projects.downloads],
        [copy.drafts, projects.drafts],
      ],
    },
    {
      title: copy.jobs,
      items: [
        [copy.total, jobs.total],
        [copy.completed, jobs.completed],
        [copy.failed, jobs.failed],
        [copy.active, jobs.active],
        [copy.queued, jobs.queued ?? 0],
        [copy.running, jobs.running ?? 0],
        [
          copy.average,
          jobs.averageMinutes === null ? "—" : `${jobs.averageMinutes} ${copy.minutes}`,
        ],
      ],
    },
    {
      title: copy.commerce,
      items: [
        ...(Object.keys(revenueByCurrency).length
          ? Object.entries(revenueByCurrency).map(([code, cents]) => [
              `${copy.revenue} ${code}`,
              formatMoney(cents, code, lang),
            ])
          : [[copy.revenue, formatMoney(commerce.revenueCents, currency, lang)]]),
        [copy.tokensIn, commerce.tokensCredited],
        [copy.tokensOut, commerce.tokensSpent],
        [copy.tokensHeld, commerce.tokensReserved ?? 0],
        [copy.tokensBack, commerce.tokensRefunded ?? 0],
        [copy.promo, commerce.promoRedemptions],
        [copy.referrals, commerce.referrals],
        [copy.referralsPaid, commerce.referralsRewarded],
      ],
    },
    {
      title: copy.storage,
      items: [
        [copy.files, storage.files],
        [copy.bytes, formatBytes(storage.bytes)],
      ],
    },
  ];

  return (
    <div className="space-y-6">
      {groups.map((group) => (
        <section key={group.title}>
          <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            {group.title}
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {group.items.map(([label, value]) => (
              <Stat key={label} label={label} value={value} />
            ))}
          </div>
        </section>
      ))}

      <section>
        <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {copy.machines}
        </h2>
        {machines.length === 0 ? (
          <p className="text-[11.5px] text-muted-foreground">{copy.noMachines}</p>
        ) : (
          <ul className="space-y-2">
            {machines.map((machine) => (
              <li
                key={`${machine.name}-${machine.last_seen_at ?? "never"}`}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border hairline bg-[hsl(var(--surface-1))] p-3 text-[11.5px]"
              >
                <span className="font-medium text-foreground">{machine.name}</span>
                <span
                  className={
                    machine.online
                      ? "rounded border border-emerald-500/40 px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em] text-emerald-300"
                      : "rounded border border-white/15 px-1.5 py-0.5 text-[10px] uppercase tracking-[0.08em] text-muted-foreground"
                  }
                >
                  {machine.online ? copy.online : copy.offline}
                </span>
                <span className="text-muted-foreground">
                  {machine.last_seen_at ? when(machine.last_seen_at, lang) : copy.never}
                </span>
                {machine.worker_version ? (
                  <span className="text-muted-foreground">v{machine.worker_version}</span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {copy.errors}
        </h2>
        {errors.length === 0 ? (
          <p className="text-[11.5px] text-muted-foreground">{copy.noErrors}</p>
        ) : (
          <ul className="space-y-1.5">
            {errors.map((entry) => (
              <li key={entry.id} className="rounded-md border border-destructive/30 bg-destructive/[0.05] p-2">
                <p className="text-[11px] text-foreground">
                  {entry.kind} · {String(entry.project_id ?? "").slice(0, 8)} ·{" "}
                  <span className="text-muted-foreground">{when(entry.created_date, lang)}</span>
                </p>
                <p className="mt-0.5 line-clamp-2 text-[11px] text-destructive/90">{entry.error || "—"}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-[10.5px] text-muted-foreground/80">
        {customers.capped || projects.capped ? `${copy.capped} ` : ""}
        {copy.measured}
      </p>
    </div>
  );
}