import { Repeat2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { range } from "./format";

export default function HookPanel({ proposal, t, onRequestHook }) {
  const hook = proposal?.hook;
  const alternatives = proposal?.hook_alternatives ?? [];
  const supported = proposal?.capabilities?.hook_alternatives === true;

  return (
    <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-3">
      <div className="mb-2 flex items-center gap-1.5">
        <Sparkles className="h-3.5 w-3.5 text-primary" />
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {t("review.hook.title")}
        </h2>
      </div>

      {hook ? (
        <div className="rounded border border-primary/25 bg-primary/[0.06] px-2.5 py-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[10px] uppercase tracking-[0.14em] text-primary/90">
              {t("review.hook.selected")}
            </span>
            <span className="text-[10.5px] text-muted-foreground mono-num">{range(hook.start, hook.end)}</span>
          </div>
          {hook.text ? <p className="mt-1 text-[12px] leading-relaxed">{hook.text}</p> : null}
          {hook.reason ? (
            <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">{hook.reason}</p>
          ) : null}
        </div>
      ) : (
        <p className="text-[11.5px] text-muted-foreground">{t("review.hook.none")}</p>
      )}

      <div className="mt-3">
        <p className="text-[10.5px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
          {t("review.hook.alternatives")}
        </p>
        {supported ? (
          <ul className="mt-1.5 space-y-1.5">
            {alternatives.map((option) => (
              <li
                key={option.id}
                className="flex flex-wrap items-center gap-2 rounded border hairline bg-white/[0.02] px-2 py-1.5"
              >
                <span className="text-[10.5px] text-muted-foreground mono-num">{range(option.start, option.end)}</span>
                <span className="min-w-0 flex-1 truncate text-[11.5px]">{option.text || option.reason || "—"}</span>
                <Button size="sm" variant="ghost" className="h-6 px-2 text-[10.5px]" onClick={() => onRequestHook(option)}>
                  <Repeat2 className="h-3 w-3" /> {t("review.hook.request")}
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">{t("review.hook.noAlternatives")}</p>
        )}
      </div>

      <Button size="sm" variant="outline" className="mt-3 w-full gap-1.5" onClick={() => onRequestHook(null)}>
        <Repeat2 className="h-3 w-3" /> {t("review.hook.request")}
      </Button>
    </section>
  );
}