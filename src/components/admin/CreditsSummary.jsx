import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";

const COPY = {
  en: {
    title: "Credit ledger",
    available: "Available",
    reserved: "Reserved",
    spent: "Spent",
    refunded: "Refunded",
    reconcile: "Reconcile jobs",
    reconcileHint: "Settles completed jobs, releases holds for failed or cancelled ones. Safe to repeat.",
    lastRun: "Checked {checked} · settled {settled} · released {released} · refunded {refunded}",
  },
  ru: {
    title: "Кредитный журнал",
    available: "Доступно",
    reserved: "Резерв",
    spent: "Израсходовано",
    refunded: "Возвращено",
    reconcile: "Сверить задачи",
    reconcileHint: "Проводит завершённые задачи и снимает резерв по неудачным и отменённым. Можно повторять.",
    lastRun: "Проверено {checked} · списано {settled} · снято {released} · возвращено {refunded}",
  },
};

export default function CreditsSummary({ credits, reconciled, busy = false, onReconcile }) {
  const { lang } = useI18n();
  const copy = COPY[lang] ?? COPY.en;
  const rows = [
    ["available", credits?.available ?? 0],
    ["reserved", credits?.reserved ?? 0],
    ["spent", credits?.spent ?? 0],
    ["refunded", credits?.refunded ?? 0],
  ];

  return (
    <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {copy.title}
      </h2>

      <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {rows.map(([key, value]) => (
          <div key={key} className="rounded border hairline bg-white/[0.02] px-2 py-1.5">
            <dt className="text-[9.5px] uppercase tracking-[0.12em] text-muted-foreground">{copy[key]}</dt>
            <dd className="mt-0.5 text-[15px] font-medium mono-num">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" className="gap-1.5" onClick={onReconcile} disabled={busy}>
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          {copy.reconcile}
        </Button>
        {reconciled ? (
          <span className="text-[10.5px] text-muted-foreground mono-num">
            {copy.lastRun
              .replace("{checked}", reconciled.checked ?? 0)
              .replace("{settled}", reconciled.settled ?? 0)
              .replace("{released}", reconciled.released ?? 0)
              .replace("{refunded}", reconciled.refunded ?? 0)}
          </span>
        ) : null}
      </div>
      <p className="mt-1.5 text-[10px] leading-relaxed text-muted-foreground/80">{copy.reconcileHint}</p>
    </section>
  );
}