import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import PreferencePanel from "@/components/create/PreferencePanel";
import { Button } from "@/components/ui/button";
import { defaultSettings, normaliseSettings } from "@/lib/edit/settings";
import { base44 } from "@/api/base44Client";
import { useAuth } from "@/lib/AuthContext";
import { useI18n } from "@/lib/i18n";

// Account defaults: the starting point for a new video. Editing itself happens inside the create
// flow, so this page is never a step a customer has to find.
export const Route = createFileRoute("/_authed/preferences")({
  head: () => ({ meta: [{ title: "Editing defaults — Samara Studio" }] }),
  component: PreferencesPage,
});

function PreferencesPage() {
  const { t } = useI18n();
  const { user, refresh } = useAuth();
  const [presetId, setPresetId] = useState("social");
  const [settings, setSettings] = useState(() => defaultSettings("social"));
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (loaded) return;
    const stored = user?.editing_defaults;
    if (stored?.preset) {
      setPresetId(stored.preset);
      setSettings(normaliseSettings(stored.settings ?? {}, { presetId: stored.preset }));
    }
    if (user) setLoaded(true);
  }, [user, loaded]);

  const choose = (id) => {
    setPresetId(id);
    setSettings(defaultSettings(id));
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

        <div className="mt-5">
          <PreferencePanel
            presetId={presetId}
            settings={settings}
            onChange={setSettings}
            onPreset={choose}
            onReset={() => setSettings(defaultSettings(presetId))}
          />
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