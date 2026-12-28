import { useI18n } from "@/lib/i18n";

const TONE = {
  error: "text-red-300/90",
  warn: "text-amber-200/90",
  info: "text-foreground/70",
};

export default function LogsPanel({ logs }) {
  const { t, lang } = useI18n();

  if (!logs?.length) {
    return <p className="text-[11.5px] text-muted-foreground">{t("processing.noLogs")}</p>;
  }

  return (
    <ul className="max-h-[320px] space-y-1 overflow-y-auto scroll-thin pr-1">
      {logs.map((line) => (
        <li key={line.id} className="flex gap-2 font-mono text-[10.5px] leading-relaxed">
          <span className="shrink-0 text-muted-foreground/70">
            {line.created_date
              ? new Date(line.created_date).toLocaleTimeString(lang === "ru" ? "ru-RU" : "en-GB", {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                })
              : "--:--:--"}
          </span>
          {line.stage ? <span className="shrink-0 text-muted-foreground">[{line.stage}]</span> : null}
          <span className={`min-w-0 break-words ${TONE[line.level] ?? TONE.info}`}>{line.message}</span>
        </li>
      ))}
    </ul>
  );
}