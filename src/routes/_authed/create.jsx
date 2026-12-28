import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Check, Loader2, Sparkles } from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import MediaUploader from "@/components/project/MediaUploader";
import EditSettings from "@/components/create/EditSettings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createProject, queueRenderJob, updateProject } from "@/lib/server-fns";
import { PRESETS, describeSettings, presetById, settingsForPreset } from "@/lib/edit/presets";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/create")({
  head: () => ({ meta: [{ title: "Create a video — Samara Studio" }] }),
  component: CreatePage,
});

function Stepper({ step }) {
  const { t } = useI18n();
  const labels = [t("create.step.preset"), t("create.step.footage"), t("create.step.settings"), t("create.step.review")];
  return (
    <ol className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
      {labels.map((label, index) => (
        <li key={label} className="flex items-center gap-2">
          <span
            className={cn(
              "grid h-5 w-5 place-items-center rounded-full border text-[10px] mono-num",
              step > index
                ? "border-emerald-400/50 bg-emerald-400/10 text-emerald-300"
                : step === index
                  ? "border-primary/70 bg-primary/15 text-foreground"
                  : "border-[hsl(var(--border))]",
            )}
          >
            {step > index ? <Check className="h-3 w-3" /> : index + 1}
          </span>
          <span className={cn(step === index && "text-foreground")}>{label}</span>
          {index < labels.length - 1 ? <span className="text-white/15">/</span> : null}
        </li>
      ))}
    </ol>
  );
}

function CreatePage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const create = useServerFn(createProject);
  const update = useServerFn(updateProject);
  const queue = useServerFn(queueRenderJob);

  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [presetId, setPresetId] = useState("social");
  const [settings, setSettings] = useState(() => settingsForPreset("social"));
  const [projectId, setProjectId] = useState(null);
  const [busy, setBusy] = useState("");

  const choosePreset = (id) => {
    setPresetId(id);
    setSettings(settingsForPreset(id));
  };

  const startProject = async () => {
    setBusy("create");
    try {
      const preset = presetById(presetId);
      const project = await create({
        data: {
          name: name.trim() || t("create.untitled"),
          mode: "ai",
          preset: presetId,
          aspect_ratio: preset.aspect,
          content_type: preset.content_type,
          edit_settings: settings,
        },
      });
      setProjectId(project.id);
      setStep(1);
    } catch (error) {
      toast.error(error?.message || t("project.new.failed"));
    } finally {
      setBusy("");
    }
  };

  const saveSettings = async () => {
    setBusy("settings");
    try {
      await update({
        data: {
          projectId,
          patch: {
            preset: presetId,
            edit_settings: settings,
            aspect_ratio: settings.video.aspect,
            ai_brief: describeSettings(presetById(presetId), settings),
          },
        },
      });
      setStep(3);
    } catch (error) {
      toast.error(error?.message || t("toast.saveFailed"));
    } finally {
      setBusy("");
    }
  };

  const submit = async () => {
    setBusy("submit");
    try {
      const brief = describeSettings(presetById(presetId), settings);
      await queue({ data: { projectId, kind: "ai_edit", brief } });
      toast.success(t("project.detail.aiQueued"));
      navigate({ to: "/projects/$projectId", params: { projectId } });
    } catch (error) {
      toast.error(error?.message || t("toast.jobFailed"));
      setBusy("");
    }
  };

  return (
    <AppShell active="/create">
      <div className="rise mx-auto max-w-3xl">
        <h1 className="text-[24px] font-semibold tracking-[-0.01em]">{t("create.title")}</h1>
        <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-muted-foreground">{t("create.subtitle")}</p>
        <div className="mt-5">
          <Stepper step={step} />
        </div>

        {step === 0 ? (
          <section className="mt-6 space-y-5">
            <div>
              <label className="text-[12px] font-medium text-muted-foreground">{t("project.new.name")}</label>
              <Input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={t("create.namePlaceholder")}
                className="mt-1.5 h-10 bg-white/5 text-[14px]"
                autoFocus
              />
            </div>

            <div>
              <p className="text-[12px] font-medium text-muted-foreground">{t("create.presetTitle")}</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => choosePreset(preset.id)}
                    className={cn(
                      "rounded-lg border p-3 text-left transition-colors",
                      presetId === preset.id
                        ? "border-primary/70 bg-primary/[0.07]"
                        : "border-[hsl(var(--border))] bg-white/[0.02] hover:border-white/25",
                    )}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-[12.5px] font-medium">{t(preset.labelKey)}</span>
                      <span className="rounded bg-white/5 px-1.5 py-0.5 text-[9.5px] text-muted-foreground mono-num">
                        {preset.aspect}
                      </span>
                    </span>
                    <span className="mt-1 block text-[11px] leading-relaxed text-muted-foreground">
                      {t(preset.bodyKey)}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <Button className="gap-1.5" onClick={startProject} disabled={busy === "create"}>
              {busy === "create" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {t("create.continue")}
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </section>
        ) : null}

        {step === 1 ? (
          <section className="mt-6 space-y-4">
            <div>
              <h2 className="text-[13px] font-medium">{t("create.footageTitle")}</h2>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">{t("create.footageBody")}</p>
            </div>
            <MediaUploader projectId={projectId} onUploaded={() => {}} />
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => setStep(0)}>
                <ArrowLeft className="h-3.5 w-3.5" /> {t("common.back")}
              </Button>
              <Button size="sm" className="gap-1.5" onClick={() => setStep(2)}>
                {t("create.continue")} <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </section>
        ) : null}

        {step === 2 ? (
          <section className="mt-6 space-y-4">
            <div>
              <h2 className="text-[13px] font-medium">{t("create.settingsTitle")}</h2>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">{t("create.settingsBody")}</p>
            </div>
            <EditSettings settings={settings} onChange={setSettings} />
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => setStep(1)}>
                <ArrowLeft className="h-3.5 w-3.5" /> {t("common.back")}
              </Button>
              <Button size="sm" className="gap-1.5" onClick={saveSettings} disabled={busy === "settings"}>
                {busy === "settings" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                {t("create.continue")} <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </section>
        ) : null}

        {step === 3 ? (
          <section className="mt-6 space-y-4">
            <div className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                {t("create.reviewTitle")}
              </p>
              <p className="mt-2 text-[13px] font-medium">{name || t("create.untitled")}</p>
              <p className="mt-1 text-[11.5px] text-muted-foreground">
                {t(presetById(presetId).labelKey)} · {settings.video.aspect} · {settings.video.resolution} ·{" "}
                {settings.video.cutting} · {settings.captions.enabled ? t("settings.captions") : t("common.none")}
              </p>
              <p className="mt-2 whitespace-pre-line text-[11px] leading-relaxed text-muted-foreground">
                {describeSettings(presetById(presetId), settings)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => setStep(2)}>
                <ArrowLeft className="h-3.5 w-3.5" /> {t("common.back")}
              </Button>
              <Button size="sm" className="gap-1.5" onClick={submit} disabled={busy === "submit"}>
                {busy === "submit" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                {t("create.submit")}
              </Button>
            </div>
            <p className="text-[10.5px] leading-relaxed text-muted-foreground">{t("create.machineNote")}</p>
          </section>
        ) : null}
      </div>
    </AppShell>
  );
}