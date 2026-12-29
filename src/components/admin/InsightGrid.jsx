import { formatMoney } from "@/lib/commerce/pricing";
import { formatBytes } from "@/lib/storage/limits";
import { useI18n } from "@/lib/i18n";

const COPY = {
  en: {
    customers: "Customers",
    total: "Total",
    new30: "New in 30 days",
    projects: "Projects",
    drafts: "Drafts",
    processing: "Processing",
    delivered: "Delivered",
    failed: "Failed",
    downloads: "Downloads",
    jobs: "Jobs",
    completed: "Completed",
    active: "Active",
    average: "Average processing",
    minutes: "min",
    commerce: "Commerce",
    revenue: "Revenue (settled)",
    orders: "Orders",
    paid: "Paid orders",
    tokensIn: "Tokens credited",
    tokensOut: "Tokens spent",
    promo: "Promo redemptions",
    referrals: "Referrals",
    referralsPaid: "Referrals rewarded",
    storage: "Storage",
    files: "Files",
    bytes: "Media stored",
    capped: "Counts are capped at the first 500 records.",
  },
  ru: {
    customers: "Клиенты",
    total: "Всего",
    new30: "Новые за 30 дней",
    projects: "Проекты",
    drafts: "Черновики",
    processing: "В обработке",
    delivered: "Доставлено",
    failed: "Ошибки",
    downloads: "Скачивания",
    jobs: "Задачи",
    completed: "Завершено",
    active: "Активные",
    average: "Средняя обработка",
    minutes: "мин",
    commerce: "Коммерция",
    revenue: "Выручка (оплачено)",
    orders: "Заказы",
    paid: "Оплаченные заказы",
    tokensIn: "Начислено токенов",
    tokensOut: "Израсходовано токенов",
    promo: "Промокоды использованы",
    referrals: "Рефералы",
    referralsPaid: "Рефералы вознаграждены",
    storage: "Хранилище",
    files: "Файлы",
    bytes: "Медиа в хранилище",
    capped: "Счётчики ограничены первыми 500 записями.",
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

export default function InsightGrid({ insights }) {
  const { lang } = useI18n();
  const copy = COPY[lang] ?? COPY.en;
  if (!insights) return null;

  const { customers, projects, jobs, commerce, storage } = insights;
  const currency = commerce?.currency ?? "EUR";

  const groups = [
    {
      title: copy.customers,
      items: [
        [copy.total, customers.total],
        [copy.new30, customers.new30],
        [copy.orders, commerce.orders],
        [copy.paid, commerce.paidOrders],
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
        [
          copy.average,
          jobs.averageMinutes === null ? "—" : `${jobs.averageMinutes} ${copy.minutes}`,
        ],
      ],
    },
    {
      title: copy.commerce,
      items: [
        [copy.revenue, formatMoney(commerce.revenueCents, currency, lang)],
        [copy.tokensIn, commerce.tokensCredited],
        [copy.tokensOut, commerce.tokensSpent],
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
      {customers.capped || projects.capped ? (
        <p className="text-[10.5px] text-muted-foreground/80">{copy.capped}</p>
      ) : null}
    </div>
  );
}