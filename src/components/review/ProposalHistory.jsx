import { History } from "lucide-react";
import StatusBadge from "@/components/StatusBadge";

export default function ProposalHistory({ proposals, latestId, t, lang }) {
  if (!proposals.length) return null;
  return (
    <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-3">
      <div className="mb-2 flex items-center gap-1.5">
        <History className="h-3.5 w-3.5 text-muted-foreground" />
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {t("review.versions.title")}
        </h2>
      </div>
      <ul className="space-y-1.5">
        {proposals.map((proposal) => (
          <li key={proposal.id} className="rounded border hairline bg-white/[0.02] px-2 py-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-[11px] mono-num">
                {t("review.version", { n: proposal.version })}
                {proposal.id === latestId ? (
                  <span className="ml-1.5 text-[9.5px] uppercase tracking-[0.12em] text-primary">
                    {t("review.versions.current")}
                  </span>
                ) : null}
              </span>
              <StatusBadge
                status={proposal.status}
                label={t(`review.status.${proposal.status}`)}
              />
            </div>
            <p className="mt-0.5 text-[10px] text-muted-foreground">
              {t(`review.source.${proposal.source}`)} ·{" "}
              {new Date(proposal.created_date).toLocaleDateString(lang === "ru" ? "ru-RU" : "en-GB", {
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}