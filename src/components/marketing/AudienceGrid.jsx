import { Briefcase, Camera, Megaphone, UserRound } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import Section from "./Section";

const GROUPS = [
  { key: "a1", icon: Camera },
  { key: "a2", icon: Briefcase },
  { key: "a3", icon: Megaphone },
  { key: "a4", icon: UserRound },
];

export default function AudienceGrid() {
  const { t } = useI18n();

  return (
    <Section
      eyebrow={t("mk.audience.eyebrow")}
      title={t("mk.audience.title")}
      lead={t("mk.audience.lead")}
    >
      <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {GROUPS.map(({ key, icon: Icon }) => (
          <div key={key} className="rounded-xl border border-ink-line bg-paper-card p-5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-paper text-ink">
              <Icon className="h-4 w-4" strokeWidth={1.6} />
            </span>
            <h3 className="mt-3 text-[14px] font-medium">{t(`mk.audience.${key}.title`)}</h3>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-muted">{t(`mk.audience.${key}.body`)}</p>
          </div>
        ))}
      </div>
    </Section>
  );
}