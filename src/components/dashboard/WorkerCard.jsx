import { Cpu, Circle } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export default function WorkerCard({ worker }) {
  const { t, lang } = useI18n();
  const online = !!worker?.last_seen_at;
  const lastSeen = worker?.last_seen_at
    ? new Date(worker.last_seen_at).toLocaleString(lang === "ru" ? "ru-RU" : "en-GB", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <div className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
      <div className="flex items-center justify-between">
        <p className="text-[12px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
          {t("dashboard.worker.title")}
        </p>
        <Cpu className="h-4 w-4 text-muted-foreground" strokeWidth={1.5} />
      </div>
      <div className="mt-3 flex items-center gap-2">
        <Circle
          className={online ? "h-2 w-2 fill-emerald-400 text-emerald-400" : "h-2 w-2 fill-white/25 text-white/25"}
        />
        <span className="text-[13px] font-medium">
          {online ? t("dashboard.worker.online") : t("dashboard.worker.offline")}
        </span>
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">
        {worker?.name || "Windows · RTX 5070 Ti"}
      </p>
      {lastSeen ? (
        <p className="mt-2 text-[11px] text-muted-foreground mono-num">
          {t("dashboard.worker.lastSeen")}: {lastSeen}
        </p>
      ) : null}
      <p className="mt-3 border-t hairline pt-3 text-[11px] leading-relaxed text-muted-foreground">
        {t("dashboard.worker.note")}
      </p>
    </div>
  );
}