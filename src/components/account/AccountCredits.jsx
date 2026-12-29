import { Link } from "@tanstack/react-router";
import { Coins } from "lucide-react";

export default function AccountCredits({ wallet, counts, t }) {
  const credits = wallet?.creditsPerVideo ?? 1;
  const stats = [
    { label: t("account.creditsAvailable"), value: wallet?.available ?? 0, strong: true },
    { label: t("account.creditsReserved"), value: wallet?.reserved ?? 0 },
    { label: t("account.creditsPerVideo"), value: credits },
    { label: t("account.usage.renders"), value: counts?.renders ?? 0 },
  ];

  return (
    <section className="rounded-lg border hairline bg-card p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {t("account.credits")}
        </h2>
        <Coins className="h-3.5 w-3.5 text-primary" />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label}>
            <p className="text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">{stat.label}</p>
            <p
              className={
                stat.strong
                  ? "text-[22px] font-semibold leading-tight mono-num"
                  : "text-[15px] font-medium leading-tight mono-num"
              }
            >
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      <p className="mt-3 text-[11.5px] leading-relaxed text-muted-foreground">{t("account.creditsHint")}</p>

      <div className="mt-3 flex flex-wrap items-center gap-3 border-t hairline pt-3 text-[11.5px]">
        <span className="text-muted-foreground">
          {t("account.usage.projects")}: <span className="mono-num text-foreground">{counts?.projects ?? 0}</span>
        </span>
        <span className="text-muted-foreground">
          {t("account.usage.media")}: <span className="mono-num text-foreground">{counts?.media ?? 0}</span>
        </span>
        <Link to="/billing" className="ml-auto text-primary hover:underline">
          {t("account.creditsTopUp")}
        </Link>
      </div>
    </section>
  );
}