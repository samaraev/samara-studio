import { Clock } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import Section from "./Section";

// Only what the pipeline applies today (see CAPABILITIES in src/lib/edit/settings.js), and a separate,
// visibly different list for what is visible in the interface but not applied yet.
const AVAILABLE = ["f1", "f2", "f3", "f4", "f5", "f6", "f7"];
const PLANNED = ["p1", "p2", "p3", "p4", "p5", "p6"];

export default function FeatureShowcase() {
  const { t } = useI18n();

  return (
    <Section
      id="features"
      tone="dark"
      eyebrow={t("mk.features.eyebrow")}
      title={t("mk.features.title")}
      lead={t("mk.features.lead")}
    >
      <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {AVAILABLE.map((key) => (
          <div
            key={key}
            className="rounded-xl border border-white/10 bg-[hsl(var(--surface-1))] p-5 transition-colors hover:border-white/20"
          >
            <div className="flex items-center gap-2">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" />
              <span className="text-[9.5px] uppercase tracking-[0.16em] text-primary/80">
                {t("mk.features.available")}
              </span>
            </div>
            <h3 className="mt-3 text-[15px] font-medium leading-snug">{t(`mk.features.${key}.title`)}</h3>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">
              {t(`mk.features.${key}.body`)}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-8 rounded-xl border border-white/10 bg-[hsl(var(--surface-0))] p-5">
        <div className="flex items-center gap-2">
          <Clock className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="text-[9.5px] uppercase tracking-[0.16em] text-muted-foreground">
            {t("mk.features.planned")}
          </span>
          <span className="ml-2 hidden text-[11px] text-muted-foreground/60 sm:inline">
            {t("mk.features.plannedNote")}
          </span>
        </div>
        <ul className="mt-3 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
          {PLANNED.map((key) => (
            <li key={key} className="flex items-baseline gap-2 text-[12.5px] text-muted-foreground/80">
              <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-muted-foreground/40" />
              {t(`mk.features.${key}`)}
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}