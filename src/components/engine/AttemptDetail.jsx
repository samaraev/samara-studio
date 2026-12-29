import { Loader2, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";

const RESOURCE_KEYS = ["peak_vram_mb", "peak_ram_mb", "gpu_seconds", "cpu_seconds"];
const OUTPUT_KEYS = ["output_width", "output_height", "output_fps", "output_duration_seconds"];

function Field({ label, value }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">{label}</p>
      <p className="truncate text-[11.5px] text-foreground/90">{value ?? "—"}</p>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div className="rounded-md border hairline bg-[hsl(var(--surface-2))] p-2.5">
      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{title}</p>
      {children}
    </div>
  );
}

export default function AttemptDetail({ attempt, loading, onClose }) {
  const { t } = useI18n();

  if (loading) {
    return (
      <div className="grid place-items-center rounded-md border hairline bg-[hsl(var(--surface-2))] py-8">
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (!attempt) return null;

  const values = attempt.values ?? {};
  const completeness = attempt.completeness ?? {};
  const cost = attempt.cost ?? {};
  const billing = attempt.billing ?? {};

  return (
    <div className="mt-3 space-y-2.5 rounded-lg border hairline bg-[hsl(var(--surface-1))] p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[12.5px] font-medium">
            {attempt.attempt_id} · {attempt.outcome ?? "unknown"}
          </p>
          <p className="truncate text-[10.5px] text-muted-foreground">
            {attempt.contract ?? "contract"} · {attempt.engine_version || "engine version not reported"}
            {attempt.restart_detected ? ` · ${t("engine.restart")}` : ""}
          </p>
        </div>
        <Button size="sm" variant="ghost" className="h-7 gap-1 px-2" onClick={onClose}>
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <Section title={t("engine.completeness")}>
          <div className="grid grid-cols-2 gap-1.5">
            <Field label={t("engine.measured")} value={completeness.measured ?? 0} />
            <Field label={t("engine.estimated")} value={completeness.estimated ?? 0} />
            <Field label={t("engine.unavailable")} value={completeness.unavailable ?? 0} />
            <Field label={t("engine.missing")} value={(completeness.costMissing ?? []).join(", ") || "—"} />
          </div>
        </Section>

        <Section title={t("engine.cost")}>
          <div className="grid grid-cols-2 gap-1.5">
            <Field label={t("engine.basis")} value={cost.basis ?? "—"} />
            <Field label={t("engine.credits")} value={cost.credits ?? 0} />
            <Field label={t("engine.held")} value={billing.held ?? cost.held ?? 0} />
            <Field label={t("engine.wouldTake")} value={billing.charged || cost.wouldTake || 0} />
          </div>
          <p className="mt-1.5 text-[10.5px] leading-relaxed text-muted-foreground">{cost.label ?? ""}</p>
          {(cost.breakdown ?? []).length ? (
            <ul className="mt-1.5 space-y-0.5">
              {cost.breakdown.map((row) => (
                <li key={row.unit} className="flex justify-between gap-2 text-[10.5px] text-foreground/80 mono-num">
                  <span className="truncate">
                    {row.unit} {row.quantity} × {row.rate}
                  </span>
                  <span>{row.credits}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {(cost.rules ?? []).length ? (
            <p className="mt-1.5 text-[10px] text-muted-foreground">
              {t("engine.rules")}: {cost.rules.map((rule) => `${rule.label} ${rule.rate}`).join(", ")}
            </p>
          ) : null}
        </Section>

        <Section title={t("engine.billing")}>
          <div className="grid grid-cols-2 gap-1.5">
            <Field label={t("engine.billing")} value={t(`engine.state.${billing.state ?? "not_billable"}`)} />
            <Field label={t("engine.credits")} value={billing.charged ?? 0} />
          </div>
          <p className="mt-1.5 text-[10.5px] leading-relaxed text-muted-foreground">{billing.note ?? ""}</p>
        </Section>

        <Section title={t("engine.resources")}>
          <div className="grid grid-cols-2 gap-1.5">
            {RESOURCE_KEYS.map((key) => (
              <Field key={key} label={key.replace(/_/g, " ")} value={values[key]} />
            ))}
          </div>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            {OUTPUT_KEYS.map((key) => (
              <Field key={key} label={key.replace(/_/g, " ")} value={values[key]} />
            ))}
          </div>
        </Section>
      </div>

      {(attempt.models ?? []).length ? (
        <Section title={t("engine.models")}>
          <ul className="space-y-0.5">
            {attempt.models.map((model, index) => (
              <li key={`${model.name}-${index}`} className="text-[10.5px] text-foreground/80">
                {[model.name, model.version, model.quantization, model.role].filter(Boolean).join(" · ")}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {attempt.error_category || attempt.error_message || (attempt.duplicate_count ?? 0) > 0 ? (
        <Section title={t("engine.errors")}>
          <p className="text-[10.5px] text-foreground/85">
            {attempt.error_category ? `${attempt.error_category}: ` : ""}
            {attempt.error_message ?? ""}
          </p>
          {(attempt.duplicate_count ?? 0) > 0 ? (
            <p className="mt-1 text-[10px] text-amber-200/85">
              {t("engine.duplicates")}: {attempt.duplicate_count}
            </p>
          ) : null}
        </Section>
      ) : null}
    </div>
  );
}