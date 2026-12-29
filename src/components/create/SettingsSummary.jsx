import { summariseSettings } from "@/lib/edit/settings";
import { useI18n } from "@/lib/i18n";

// What was chosen, as compact chips. Used before starting and again on the processing screen, where
// it comes from the frozen snapshot rather than the live project.
export default function SettingsSummary({ presetId, settings, title }) {
  const { t } = useI18n();
  const rows = summariseSettings(presetId, settings);

  return (
    <div>
      {title ? (
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{title}</p>
      ) : null}
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {rows.map((row) => (
          <li
            key={row.id}
            className="rounded-full border border-[hsl(var(--border))] bg-white/[0.03] px-2.5 py-1 text-[10.5px] text-muted-foreground"
          >
            {t(row.labelKey)}{" "}
            <span className="text-foreground/90">{row.valueKey ? t(row.valueKey) : row.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}