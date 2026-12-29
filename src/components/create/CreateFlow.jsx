import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2, Sparkles } from "lucide-react";
import MediaUploader from "@/components/project/MediaUploader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ACTIVE_JOB_STATUSES } from "@/lib/commerce/billing";
import { defaultSettings, normaliseSettings, settingsBrief } from "@/lib/edit/settings";
import { presetById } from "@/lib/edit/presets";
import { createProject, getEditQuote, getEditRun, queueRenderJob, saveEditSettings } from "@/lib/server-fns";
import { useAuth } from "@/lib/AuthContext";
import { useI18n } from "@/lib/i18n";
import CreditSummary from "./CreditSummary";
import FlowSteps from "./FlowSteps";
import PreferencePanel from "./PreferencePanel";
import ProcessingPanel from "./ProcessingPanel";
import SettingsSummary from "./SettingsSummary";

// One page, three moments: upload, preferences (appearing on their own once the source is ready),
// and processing. Nothing here asks the customer to visit another screen to configure the edit.
export default function CreateFlow({ initialProjectId }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const navigate = useNavigate();
  const create = useServerFn(createProject);
  const save = useServerFn(saveEditSettings);
  const quoteFn = useServerFn(getEditQuote);
  const loadState = useServerFn(getEditRun);
  const queue = useServerFn(queueRenderJob);

  const [projectId, setProjectId] = useState(initialProjectId ?? null);
  const [presetId, setPresetId] = useState("social");
  const [settings, setSettings] = useState(() => defaultSettings("social"));
  const [assets, setAssets] = useState(0);
  const [quote, setQuote] = useState(null);
  const [job, setJob] = useState(null);
  const [project, setProject] = useState(null);
  const [proposal, setProposal] = useState(null);
  const [workerOnline, setWorkerOnline] = useState(false);
  const [phase, setPhase] = useState(initialProjectId ? "loading" : "editing");
  const [name, setName] = useState("");
  const [saving, setSaving] = useState("");
  const [starting, setStarting] = useState(false);

  const projectRef = useRef(projectId);
  const presetRef = useRef(presetId);
  const hydratedRef = useRef(null);
  const creatingRef = useRef(null);
  const seededRef = useRef(false);
  const saveTimer = useRef(null);

  useEffect(() => {
    projectRef.current = projectId;
  }, [projectId]);
  useEffect(() => {
    presetRef.current = presetId;
  }, [presetId]);

  useEffect(() => {
    if (!initialProjectId) return;
    setProjectId((current) => (current === initialProjectId ? current : initialProjectId));
  }, [initialProjectId]);

  // A project opened by URL keeps the settings it was left with, so leaving and returning is safe.
  useEffect(() => {
    if (!initialProjectId || hydratedRef.current === initialProjectId) return undefined;
    let cancelled = false;
    hydratedRef.current = initialProjectId;
    loadState({ data: { projectId: initialProjectId } })
      .then((state) => {
        if (cancelled || !state) return;
        const preset = state.project.preset ?? "social";
        setPresetId(preset);
        setProject(state.project);
        setSettings(normaliseSettings(state.project.edit_settings ?? {}, { presetId: preset }));
        setAssets(state.mediaCount ?? 0);
        setJob(state.job ?? null);
        setProposal(state.proposal ?? null);
        setWorkerOnline(state.workerOnline === true);
        setPhase(
          state.job && ACTIVE_JOB_STATUSES.includes(state.job.status)
            ? "processing"
            : state.job?.status === "completed"
              ? "done"
              : "editing",
        );
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, [initialProjectId, loadState]);

  // A customer's saved account defaults are the starting point for a brand-new video.
  useEffect(() => {
    if (seededRef.current || projectRef.current || !user?.editing_defaults?.preset) return;
    seededRef.current = true;
    const stored = user.editing_defaults;
    setPresetId(stored.preset);
    setSettings(normaliseSettings(stored.settings ?? {}, { presetId: stored.preset }));
  }, [user]);

  useEffect(() => {
    if (!projectId) return undefined;
    let cancelled = false;
    quoteFn({ data: { projectId } })
      .then((value) => {
        if (!cancelled) setQuote(value);
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, [projectId, quoteFn]);

  // Only real progress from the machine: the page asks the job, it never invents a percentage.
  useEffect(() => {
    if (phase !== "processing" || !projectId) return undefined;
    const timer = setInterval(() => {
      loadState({ data: { projectId } })
        .then((state) => {
          if (!state) return;
          setJob(state.job ?? null);
          setProposal(state.proposal ?? null);
          setWorkerOnline(state.workerOnline === true);
          if (state.job && !ACTIVE_JOB_STATUSES.includes(state.job.status)) {
            setPhase(state.job.status === "completed" ? "done" : "failed");
            quoteFn({ data: { projectId } }).then(setQuote).catch(() => null);
          }
        })
        .catch(() => null);
    }, 4000);
    return () => clearInterval(timer);
  }, [phase, projectId, loadState, quoteFn]);

  const persist = useCallback(
    (next, presetOverride) => {
      setSettings(next);
      if (!projectRef.current) return;
      const preset = presetOverride ?? presetRef.current;
      setSaving("pending");
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        save({ data: { projectId: projectRef.current, settings: next, preset } })
          .then(() => setSaving("saved"))
          .catch((error) => {
            setSaving("");
            toast.error(error?.message || t("toast.saveFailed"));
          });
      }, 700);
    },
    [save, t],
  );

  // Two files may be chosen at once, so the project is created once and both uploads share it.
  const ensureProject = useCallback(
    async (file) => {
      if (projectRef.current) return projectRef.current;
      if (creatingRef.current) return creatingRef.current;
      creatingRef.current = (async () => {
        const fromFile = file?.name ? file.name.replace(/\.[^.]+$/, "") : "";
        const projectName = (name.trim() || fromFile || t("create.untitled")).slice(0, 160);
        const preset = presetById(presetRef.current);
        const created = await create({
          data: {
            name: projectName,
            mode: "ai",
            preset: presetRef.current,
            aspect_ratio: settings.video.aspect,
            content_type: preset.content_type,
            edit_settings: settings,
          },
        });
        projectRef.current = created.id;
        hydratedRef.current = created.id;
        setProjectId(created.id);
        setProject(created);
        setName(projectName);
        navigate({ to: "/create", search: { project: created.id }, replace: true });
        return created.id;
      })().finally(() => {
        creatingRef.current = null;
      });
      return creatingRef.current;
    },
    [create, navigate, name, settings, t],
  );

  const choosePreset = (id) => {
    setPresetId(id);
    persist(defaultSettings(id), id);
  };

  const reset = () => {
    persist(defaultSettings(presetId), presetId);
    toast.success(t("flow.settings.reset.done"));
  };

  const start = async () => {
    if (!projectId || assets < 1) return;
    setStarting(true);
    // A pending debounce would land after the job starts and be refused, so it is dropped here.
    clearTimeout(saveTimer.current);
    setSaving("");
    try {
      await save({ data: { projectId, settings, preset: presetId } });
      const created = await queue({
        data: { projectId, kind: "ai_edit", brief: settingsBrief(presetId, settings) },
      });
      setJob(created);
      setPhase("processing");
      quoteFn({ data: { projectId } }).then(setQuote).catch(() => null);
    } catch (error) {
      toast.error(error?.message || t("toast.jobFailed"));
    } finally {
      setStarting(false);
    }
  };

  if (phase === "loading") {
    return (
      <div className="grid place-items-center py-20">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
      </div>
    );
  }

  if (phase !== "editing") {
    return (
      <div className="rise mx-auto max-w-5xl">
        <header className="mb-5">
          <h1 className="text-[22px] font-semibold tracking-[-0.01em] sm:text-[24px]">{t("create.title")}</h1>
          <div className="mt-3">
            <FlowSteps active={2} />
          </div>
        </header>
        <ProcessingPanel
          job={job}
          project={project ?? { id: projectId }}
          presetId={presetId}
          workerOnline={workerOnline}
          proposal={proposal}
          onRetry={() => {
            setJob(null);
            setPhase("editing");
          }}
        />
      </div>
    );
  }

  const ready = assets > 0;
  const insufficient = quote ? quote.short > 0 : false;

  return (
    <div className="rise mx-auto max-w-5xl">
      <header>
        <h1 className="text-[22px] font-semibold tracking-[-0.01em] sm:text-[24px]">{t("create.title")}</h1>
        <p className="mt-1 max-w-xl text-[12.5px] leading-relaxed text-muted-foreground">{t("create.subtitle")}</p>
        <div className="mt-3">
          <FlowSteps active={ready ? 1 : 0} />
        </div>
      </header>

      <div className="mt-5 grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        <div className="space-y-3">
          <section className="rounded-2xl border hairline bg-[hsl(var(--surface-1))] p-4">
            <label htmlFor="video-name" className="text-[11.5px] font-medium text-muted-foreground">
              {t("flow.name.label")}
            </label>
            <Input
              id="video-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={t("flow.name.placeholder")}
              className="mt-1.5 h-10 bg-white/5 text-[13.5px]"
            />
            <p className="mt-1 text-[10.5px] text-muted-foreground">{t("flow.name.hint")}</p>

            <h2 className="mt-4 text-[13px] font-medium">{t("flow.upload.title")}</h2>
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-muted-foreground">{t("flow.upload.body")}</p>
            <div className="mt-3">
              <MediaUploader
                projectId={projectId}
                ensureProject={ensureProject}
                onAsset={() => setAssets((count) => count + 1)}
                onUploaded={() => {}}
              />
            </div>
            {ready ? (
              <p className="mt-2 text-[11px] text-emerald-300/85">{t("flow.upload.ready")}</p>
            ) : null}
          </section>

          {ready ? (
            <div className="rise">
              <PreferencePanel
                presetId={presetId}
                settings={settings}
                onChange={persist}
                onPreset={choosePreset}
                onReset={reset}
                locked={false}
              />
            </div>
          ) : null}
        </div>

        <aside className="space-y-3 lg:sticky lg:top-20">
          {ready ? (
            <>
              <CreditSummary quote={quote} />
              <section className="rounded-2xl border hairline bg-[hsl(var(--surface-1))] p-4">
                <SettingsSummary presetId={presetId} settings={settings} />
                <Button className="mt-3 w-full gap-1.5" onClick={start} disabled={starting || insufficient}>
                  {starting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  {starting ? t("flow.start.working") : t("flow.start")}
                </Button>
                <p className="mt-2 min-h-[14px] text-[10px] text-muted-foreground">
                  {saving === "pending" ? t("flow.settings.saving") : saving === "saved" ? t("flow.settings.saved") : null}
                </p>
              </section>
            </>
          ) : (
            <p className="rounded-2xl border border-dashed hairline px-3 py-4 text-[11.5px] leading-relaxed text-muted-foreground">
              {t("flow.start.needFootage")}
            </p>
          )}
        </aside>
      </div>

      <p className="mt-4 max-w-2xl text-[10.5px] leading-relaxed text-muted-foreground">{t("create.machineNote")}</p>
    </div>
  );
}