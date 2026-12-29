import { RotateCcw } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { PRESETS } from "@/lib/edit/presets";
import { ASPECTS, CUTTING, PACING } from "@/lib/edit/settings";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import CaptionLook from "./CaptionLook";
import ChipRow from "./ChipRow";
import PanelSection from "./PanelSection";
import PlannedGroups from "./PlannedGroups";
import SettingRow from "./SettingRow";

// The whole editing preference set, compact: four core groups open, everything the engine cannot
// apply yet folded away and badged.
export default function PreferencePanel({ presetId, settings, onChange, onPreset, onReset, locked = false }) {
  const { t } = useI18n();
  const set = (group, key, value) => onChange({ ...settings, [group]: { ...settings[group], [key]: value } });

  return (
    <section className="overflow-hidden rounded-2xl border hairline bg-[hsl(var(--surface-1))]">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b hairline px-4 py-3.5">
        <div className="min-w-0">
          <h2 className="text-[14px] font-medium">{t("flow.settings.title")}</h2>
          <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">
            {locked ? t("flow.settings.locked") : t("flow.settings.body")}
          </p>
        </div>
        <button
          type="button"
          onClick={onReset}
          disabled={locked}
          className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[hsl(var(--border))] px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
        >
          <RotateCcw className="h-3 w-3" />
          {t("flow.settings.reset")}
        </button>
      </header>

      <div className="space-y-2 p-3.5">
        <PanelSection title={t("flow.section.style")} defaultOpen>
          <div className="flex flex-wrap gap-1.5 py-2">
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                disabled={locked}
                aria-pressed={presetId === preset.id}
                onClick={() => onPreset(preset.id)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[11px] transition-colors disabled:opacity-55",
                  presetId === preset.id
                    ? "border-primary/70 bg-primary/15 text-foreground"
                    : "border-[hsl(var(--border))] text-muted-foreground hover:text-foreground",
                )}
              >
                {t(preset.labelKey)}
              </button>
            ))}
          </div>
        </PanelSection>

        <PanelSection title={t("flow.section.format")} defaultOpen>
          <SettingRow label={t("settings.aspect")} help={t("flow.help.format")} stacked>
            <ChipRow
              value={settings.video.aspect}
              options={ASPECTS.map((value) => ({ value, label: value }))}
              onChange={(value) => set("video", "aspect", value)}
              disabled={locked}
            />
          </SettingRow>
          <SettingRow label={t("settings.resolution")} help={t("flow.help.resolution")} stacked>
            <ChipRow
              value={settings.video.resolution}
              options={[
                { value: "1080p", label: t("flow.output.1080p") },
                { value: "4k", label: t("flow.output.4k"), disabled: true },
              ]}
              onChange={(value) => set("video", "resolution", value)}
              disabled={locked}
            />
            <p className="mt-1.5 text-[10px] leading-relaxed text-muted-foreground">{t("flow.output.4kNote")}</p>
          </SettingRow>
        </PanelSection>

        <PanelSection title={t("flow.section.captions")} defaultOpen>
          <SettingRow label={t("flow.captions.enabled")} help={t("flow.help.captions")}>
            <Switch
              checked={settings.captions.enabled}
              onCheckedChange={(value) => set("captions", "enabled", value)}
              disabled={locked}
            />
          </SettingRow>
          <CaptionLook captions={settings.captions} />
        </PanelSection>

        <PanelSection title={t("flow.section.editing")} defaultOpen>
          <SettingRow label={t("flow.editing.cutting")} help={t("flow.help.cutting")} stacked>
            <ChipRow
              value={settings.video.cutting}
              options={CUTTING.map((value) => ({ value, label: t(`flow.value.${value}`) }))}
              onChange={(value) => set("video", "cutting", value)}
              disabled={locked}
            />
          </SettingRow>
          <SettingRow label={t("flow.editing.pacing")} help={t("flow.help.pacing")} stacked>
            <ChipRow
              value={settings.video.pacing}
              options={PACING.map((value) => ({ value, label: t(`flow.value.${value}`) }))}
              onChange={(value) => set("video", "pacing", value)}
              disabled={locked}
            />
          </SettingRow>
          <SettingRow label={t("flow.editing.hook")} help={t("flow.help.hook")}>
            <Switch
              checked={settings.video.hook}
              onCheckedChange={(value) => set("video", "hook", value)}
              disabled={locked}
            />
          </SettingRow>
          <SettingRow label={t("flow.editing.silence")} help={t("flow.help.silence")}>
            <Switch
              checked={settings.video.removeSilences}
              onCheckedChange={(value) => set("video", "removeSilences", value)}
              disabled={locked}
            />
          </SettingRow>
        </PanelSection>

        <PlannedGroups />

        <p className="px-1 pt-1 text-[10px] leading-relaxed text-muted-foreground">{t("flow.legend")}</p>
      </div>
    </section>
  );
}