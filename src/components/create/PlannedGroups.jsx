import { useI18n } from "@/lib/i18n";
import PanelSection from "./PanelSection";
import SettingRow from "./SettingRow";

// The groups the local engine does not implement yet. They are listed with an honest badge instead
// of a control that would change nothing.
const GROUPS = [
  {
    titleKey: "flow.section.enhance",
    rows: ["flow.enhance.emoji", "flow.enhance.callouts", "flow.enhance.highlight"],
  },
  {
    titleKey: "flow.section.audio",
    rows: ["flow.audio.cleanup", "flow.audio.enhance", "flow.audio.music", "flow.audio.sfx"],
  },
  {
    titleKey: "flow.section.visual",
    rows: ["flow.visual.transitions", "flow.visual.mediaCards", "flow.visual.motion", "flow.visual.zoom", "flow.visual.titles"],
  },
];

export default function PlannedGroups() {
  const { t } = useI18n();
  return (
    <>
      {GROUPS.map((group) => (
        <PanelSection key={group.titleKey} title={t(group.titleKey)} soon>
          {group.rows.map((rowKey) => (
            <SettingRow key={rowKey} label={t(rowKey)} help={t("flow.help.planned")} soon />
          ))}
        </PanelSection>
      ))}
    </>
  );
}