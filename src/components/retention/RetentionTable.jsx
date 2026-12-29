import { formatBytes } from "@/lib/storage/limits";

const COPY = {
  en: {
    empty: "No delivered videos yet.",
    project: "Project",
    customer: "Customer",
    state: "State",
    deadline: "Expires",
    lastDownload: "Last download",
    size: "Size",
    never: "Never",
    states: { expire: "Expired", keep: "Retained" },
    reasons: {
      active: "job running",
      downloaded: "downloaded",
      never_downloaded: "never downloaded",
      unknown_delivery_time: "unknown delivery date",
      no_delivery: "no delivery",
    },
    legacy: "not in object storage",
  },
  ru: {
    empty: "Пока нет готовых видео.",
    project: "Проект",
    customer: "Клиент",
    state: "Состояние",
    deadline: "Истекает",
    lastDownload: "Последнее скачивание",
    size: "Размер",
    never: "Никогда",
    states: { expire: "Истекло", keep: "Хранится" },
    reasons: {
      active: "задача выполняется",
      downloaded: "скачано",
      never_downloaded: "не скачано",
      unknown_delivery_time: "дата неизвестна",
      no_delivery: "нет доставки",
    },
    legacy: "вне объектного хранилища",
  },
};

const formatDate = (value, lang) =>
  value
    ? new Date(value).toLocaleString(lang === "ru" ? "ru-RU" : "en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

export default function RetentionTable({ rows = [], lang = "en" }) {
  const copy = COPY[lang] ?? COPY.en;

  if (!rows.length) {
    return <p className="py-6 text-center text-[11.5px] text-muted-foreground">{copy.empty}</p>;
  }

  return (
    <div className="overflow-x-auto scroll-thin">
      <table className="w-full border-collapse text-[11.5px]">
        <thead>
          <tr className="border-b hairline text-left text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            <th className="py-1.5 pr-3 font-medium">{copy.project}</th>
            <th className="py-1.5 pr-3 font-medium">{copy.customer}</th>
            <th className="py-1.5 pr-3 font-medium">{copy.state}</th>
            <th className="py-1.5 pr-3 font-medium">{copy.deadline}</th>
            <th className="py-1.5 pr-3 font-medium">{copy.lastDownload}</th>
            <th className="py-1.5 text-right font-medium">{copy.size}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.projectId} className="border-b border-white/5 last:border-0 align-top">
              <td className="max-w-[200px] py-1.5 pr-3">
                <span className="block truncate">{row.name}</span>
                {row.key ? (
                  <span className="block truncate text-[10px] text-muted-foreground/70 mono-num">{row.key}</span>
                ) : (
                  <span className="block text-[10px] text-amber-200/70">{copy.legacy}</span>
                )}
              </td>
              <td className="max-w-[170px] truncate py-1.5 pr-3 text-muted-foreground">
                {row.customerEmail || "—"}
              </td>
              <td className="py-1.5 pr-3">
                <span className={row.state === "expire" ? "text-red-300/90" : "text-emerald-300/80"}>
                  {copy.states[row.state] ?? row.state}
                </span>
                <span className="ml-1 text-[10px] text-muted-foreground">
                  · {copy.reasons[row.reason] ?? row.reason}
                </span>
              </td>
              <td className="py-1.5 pr-3 text-muted-foreground mono-num">{formatDate(row.deleteAfter, lang)}</td>
              <td className="py-1.5 pr-3 text-muted-foreground mono-num">
                {row.lastDownloadedAt ? formatDate(row.lastDownloadedAt, lang) : copy.never}
              </td>
              <td className="py-1.5 text-right text-muted-foreground mono-num">
                {row.bytes ? formatBytes(row.bytes) : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}