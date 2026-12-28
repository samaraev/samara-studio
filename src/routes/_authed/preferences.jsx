import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import EditSettings from "@/components/create/EditSettings";
import { Button } from "@/components/ui/button";
import { PRESETS, settingsForPreset } from "@/lib/edit/presets";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/preferences")({
  head: () => ({ meta: [{ title: "Editing preferences — Samara Studio" }] }),
  component: PreferencesPage,
});

function PreferencesPage() {
  const { t } = useI18n();
  const { user, refresh } = useAuth();
  const [presetId, setPresetId] = useState("social");
  const [settings, setSettings] = useState(() => settingsForPreset("social"));
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (loaded) return;
    const stored = user?.editing_defaults;
    if (stored?.preset) {
      setPresetId(stored.preset);
      setSettings(stored.settings ?? settingsForPreset(stored.preset));
    }
    if (user) setLoaded(true);
  }, [user, loaded]);

  const choose = (id) => {
    setPresetId(id);
    setSettings(settingsForPreset(id));
  };

  const save = async () => {
    setBusy(true);
    try {
      await base44.auth.updateMe({ editing_defaults: { preset: presetId, settings } });
      await refresh();
      toast.success(t("preferences.saved"));
    } catch (error) {
      toast.error(error?.message || t("toast.saveFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell active="/preferences">
      <div className="rise mx-auto max-w-3xl">
        <h1 className="text-[24px] font-semibold tracking-[-0.01em]">{t("preferences.title")}</h1>
        <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-muted-foreground">{t("preferences.subtitle")}</p>

        <div className="mt-6">
          <p className="text-[12px] font-medium text-muted-foreground">{t("create.presetTitle")}</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => choose(preset.id)}
                className={cn(
                  "rounded-full border px-3 py-1 text-[11.5px] transition-colors",
                  presetId === preset.id
                    ? "border-primary/70 bg-primary/10 text-foreground"
                    : "border-[hsl(var(--border))] text-muted-foreground hover:text-foreground",
                )}
              >
                {t(preset.labelKey)}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5">
          <EditSettings settings={settings} onChange={setSettings} />
        </div>

        <Button className="mt-5 gap-1.5" onClick={save} disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {t("common.save")}
        </Button>
        <p className="mt-2 text-[10.5px] leading-relaxed text-muted-foreground">{t("preferences.note")}</p>
      </div>
    </AppShell>
  );
}