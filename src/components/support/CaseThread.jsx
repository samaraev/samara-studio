import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

// One case, as both sides see it. Internal notes are never part of this record: they live in an
// owner-only entity and are rendered by the owner panel, not here.
export default function CaseThread({ record }) {
  const { t } = useI18n();
  if (!record) return null;

  const messages = [
    { author: "customer", body: record.message, at: record.created_date },
    ...(Array.isArray(record.replies) ? record.replies : []),
  ];

  return (
    <ol className="space-y-2.5">
      {messages.map((message, index) => {
        const support = message.author === "support";
        return (
          <li
            key={`${message.at ?? index}-${index}`}
            className={cn(
              "rounded-lg border p-3",
              support
                ? "border-primary/30 bg-primary/[0.06]"
                : "border-[hsl(var(--border))] bg-[hsl(var(--surface-1))]",
            )}
          >
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                {support ? t("support.team") : t("support.you")}
              </span>
              <span className="text-[10px] text-muted-foreground/80">
                {message.at
                  ? new Date(message.at).toLocaleString("en-GB", {
                      dateStyle: "short",
                      timeStyle: "short",
                      timeZone: "UTC",
                    })
                  : ""}
              </span>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-[12.5px] leading-relaxed text-foreground">
              {message.body}
            </p>
          </li>
        );
      })}
    </ol>
  );
}