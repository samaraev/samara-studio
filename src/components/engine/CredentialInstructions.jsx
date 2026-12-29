import { Terminal } from "lucide-react";
import { useI18n } from "@/lib/i18n";

const STEPS = [
  { title: "engineCred.manual1", body: "engineCred.manual1Body" },
  { title: "engineCred.manual2", body: "engineCred.manual2Body" },
  { title: "engineCred.manual3", body: "engineCred.manual3Body" },
  { title: "engineCred.manual4", body: "engineCred.manual4Body" },
];

export default function CredentialInstructions() {
  const { t } = useI18n();

  return (
    <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
      <div className="flex items-center gap-2">
        <Terminal className="h-3.5 w-3.5 text-muted-foreground" strokeWidth={1.75} />
        <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {t("engineCred.manualTitle")}
        </h2>
      </div>
      <p className="mt-1 max-w-[680px] text-[11px] leading-relaxed text-muted-foreground">
        {t("engineCred.manualBody")}
      </p>

      <ol className="mt-3 space-y-2.5">
        {STEPS.map((step, index) => (
          <li key={step.title} className="flex gap-2.5">
            <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border hairline text-[9.5px] mono-num">
              {index + 1}
            </span>
            <div className="min-w-0">
              <p className="text-[11.5px] font-medium text-foreground/90">{t(step.title)}</p>
              <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted-foreground">{t(step.body)}</p>
            </div>
          </li>
        ))}
      </ol>

      <p className="mt-3 rounded-md border hairline bg-[hsl(var(--surface-2))] p-2 text-[10.5px] leading-relaxed text-muted-foreground">
        {t("engineCred.manualFootnote")}
      </p>
    </section>
  );
}