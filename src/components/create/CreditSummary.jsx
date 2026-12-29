import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

function Row({ label, value, strong = false }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-[11.5px] text-muted-foreground">{label}</dt>
      <dd className={cn("mono-num text-[12px]", strong ? "font-medium text-foreground" : "text-foreground/80")}>
        {value}
      </dd>
    </div>
  );
}

// The same numbers the ledger will use: what the hold is, what is free, and what remains after it.
export default function CreditSummary({ quote }) {
  const { t } = useI18n();

  if (!quote) {
    return <div className="h-[132px] animate-pulse rounded-2xl border hairline bg-[hsl(var(--surface-1))]" />;
  }

  const cost = quote.credits === 0
    ? t("flow.credit.none")
    : quote.credits === 1
      ? t("flow.credit.one")
      : t("flow.credit.credits", { n: quote.credits });

  return (
    <section className="rounded-2xl border hairline bg-[hsl(var(--surface-1))] p-4">
      <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {t("flow.credit.title")}
      </p>
      <dl className="mt-2.5 space-y-1.5">
        <Row label={t("flow.credit.cost")} value={cost} strong />
        <Row label={t("flow.credit.balance")} value={quote.balance} />
        <Row label={t("flow.credit.reserved")} value={quote.reserved} />
        <Row label={t("flow.credit.after")} value={quote.after} />
      </dl>

      {!quote.enforce ? (
        <p className="mt-2.5 text-[10.5px] leading-relaxed text-muted-foreground">{t("flow.credit.enforceOff")}</p>
      ) : null}

      {quote.short > 0 ? (
        <p className="mt-2.5 rounded-md border border-amber-400/20 bg-amber-400/[0.06] px-2 py-1.5 text-[10.5px] leading-relaxed text-amber-100/90">
          {t("flow.credit.insufficient", { n: quote.short })}{" "}
          <Link to="/billing" className="underline decoration-amber-200/40 underline-offset-2">
            {t("flow.credit.topUp")}
          </Link>
        </p>
      ) : null}
    </section>
  );
}