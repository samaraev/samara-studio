import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { requireOperatorRoute } from "@/lib/adminGuard";
import { toast } from "sonner";
import { AlertTriangle, HardDrive, Loader2, PlugZap, RefreshCw, Save, Trash2 } from "lucide-react";
import AppShell from "@/components/shell/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getStorageOverview, saveStorageSettings, sweepUploadSessions, testStorageConnection } from "@/lib/storage-fns";
import { formatBytes } from "@/lib/storage/limits";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authed/storage")({
  beforeLoad: requireOperatorRoute,
  head: () => ({ meta: [{ title: "Storage — Samara Studio" }] }),
  component: StoragePage,
});

const GB = 1024 * 1024 * 1024;
const MB = 1024 * 1024;

function Stat({ label, value }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b hairline py-1 last:border-0">
      <span className="text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">{label}</span>
      <span className="text-[11.5px] mono-num">{value}</span>
    </div>
  );
}

function Field({ label, value, onChange, suffix, step = 1 }) {
  return (
    <label className="block">
      <span className="text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">{label}</span>
      <span className="mt-1 flex items-center gap-1.5">
        <Input
          type="number"
          step={step}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-8 bg-white/5 text-[12px] mono-num"
        />
        {suffix ? <span className="text-[10px] text-muted-foreground">{suffix}</span> : null}
      </span>
    </label>
  );
}

function StoragePage() {
  const { t } = useI18n();
  const load = useServerFn(getStorageOverview);
  const test = useServerFn(testStorageConnection);
  const save = useServerFn(saveStorageSettings);
  const sweep = useServerFn(sweepUploadSessions);

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState(null);
  const [form, setForm] = useState(null);

  const reload = useCallback(() => {
    setLoading(true);
    load()
      .then((value) => {
        setData(value);
        setForm({
          maxFileGb: Math.round((value.settings.max_file_bytes / GB) * 10) / 10,
          maxProjectGb: Math.round((value.settings.max_project_bytes / GB) * 10) / 10,
          maxOutputGb: Math.round((value.settings.max_output_bytes / GB) * 10) / 10,
          maxFiles: value.settings.max_files_per_project,
          signedUrl: value.settings.signed_url_seconds,
          partSizeMb: Math.round(value.settings.part_size_bytes / MB),
          retention: value.settings.retention_days,
          provider: value.settings.provider_override,
          bucket: value.settings.bucket_override,
          endpoint: value.settings.endpoint_override,
          region: value.settings.region_override,
        });
        setError("");
      })
      .catch((reason) => setError(reason?.message || t("storage.adminOnly")))
      .finally(() => setLoading(false));
  }, [load, t]);

  useEffect(() => {
    reload();
  }, [reload]);

  const runTest = async () => {
    setBusy("test");
    try {
      const value = await test();
      setResult(value);
      toast[value.ok ? "success" : "error"](value.message);
    } catch (reason) {
      toast.error(reason?.message || t("storage.adminOnly"));
    } finally {
      setBusy("");
    }
  };

  const runSweep = async () => {
    setBusy("sweep");
    try {
      const value = await sweep();
      toast.success(`${t("storage.cleaned")}: ${value.aborted}`);
      reload();
    } catch (reason) {
      toast.error(reason?.message || t("storage.adminOnly"));
    } finally {
      setBusy("");
    }
  };

  const persist = async () => {
    setBusy("save");
    try {
      await save({
        data: {
          max_file_bytes: Math.round(Number(form.maxFileGb) * GB),
          max_project_bytes: Math.round(Number(form.maxProjectGb) * GB),
          max_output_bytes: Math.round(Number(form.maxOutputGb) * GB),
          max_files_per_project: Number(form.maxFiles),
          signed_url_seconds: Number(form.signedUrl),
          part_size_bytes: Math.round(Number(form.partSizeMb) * MB),
          retention_days: Number(form.retention),
          provider_override: form.provider,
          bucket_override: form.bucket,
          endpoint_override: form.endpoint,
          region_override: form.region,
        },
      });
      toast.success(t("storage.saved"));
      reload();
    } catch (reason) {
      toast.error(reason?.message || t("toast.saveFailed"));
    } finally {
      setBusy("");
    }
  };

  if (loading && !data) {
    return (
      <AppShell active="/storage">
        <div className="grid place-items-center py-24">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      </AppShell>
    );
  }

  if (error) {
    return (
      <AppShell active="/storage">
        <p className="max-w-lg text-[12.5px] leading-relaxed text-muted-foreground">{error}</p>
      </AppShell>
    );
  }

  return (
    <AppShell active="/storage">
      <div className="rise mx-auto max-w-4xl">
        <h1 className="flex items-center gap-2 text-[24px] font-semibold tracking-[-0.01em]">
          <HardDrive className="h-5 w-5 text-primary" strokeWidth={1.7} /> {t("storage.title")}
        </h1>
        <p className="mt-1 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">{t("storage.subtitle")}</p>

        {!data.configured ? (
          <div className="mt-4 rounded-lg border border-amber-400/25 bg-amber-400/[0.06] p-3">
            <p className="flex items-center gap-1.5 text-[12px] font-medium text-amber-100">
              <AlertTriangle className="h-3.5 w-3.5" /> {t("storage.notConfigured")}
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-amber-100/80">
              {t("storage.missing")}: <span className="mono-num">{data.missingSecrets.join(", ") || "—"}</span>
            </p>
            <p className="mt-1 text-[10.5px] leading-relaxed text-amber-100/70">{t("storage.secretsNote")}</p>
          </div>
        ) : null}

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              {t("storage.provider")}
            </p>
            <div className="mt-2">
              <Stat label={t("storage.provider")} value={data.provider} />
              <Stat label={t("storage.bucket")} value={data.bucket || "—"} />
              <Stat label={t("storage.endpoint")} value={data.endpoint || "—"} />
              <Stat label={t("storage.region")} value={data.region || "—"} />
              <Stat label={t("storage.status")} value={data.configured ? t("storage.configured") : t("storage.notConfigured")} />
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" className="gap-1.5" onClick={runTest} disabled={busy === "test"}>
                {busy === "test" ? <Loader2 className="h-3 w-3 animate-spin" /> : <PlugZap className="h-3 w-3" />}
                {t("storage.test")}
              </Button>
              <Button size="sm" variant="ghost" className="gap-1.5" onClick={reload} disabled={busy === "test"}>
                <RefreshCw className="h-3 w-3" /> {t("common.refresh")}
              </Button>
            </div>
            {result ? (
              <p className={`mt-2 text-[10.5px] leading-relaxed ${result.ok ? "text-emerald-300/85" : "text-red-300/85"}`}>
                {result.message}
              </p>
            ) : null}
          </section>

          <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              {t("storage.usage")}
            </p>
            <div className="mt-2">
              <Stat label={t("storage.total")} value={formatBytes(data.usage.bytes + data.usage.renderBytes)} />
              <Stat label={t("storage.files")} value={data.usage.files} />
              <Stat label={t("storage.renders")} value={`${data.usage.renders} · ${formatBytes(data.usage.renderBytes)}`} />
              <Stat label={t("storage.active")} value={data.sessions.active} />
              <Stat label={t("storage.failed")} value={data.sessions.failed} />
              <Stat label={t("storage.expired")} value={data.sessions.expired} />
            </div>
            <Button
              size="sm"
              variant="ghost"
              className="mt-3 gap-1.5"
              onClick={runSweep}
              disabled={busy === "sweep" || !data.configured}
            >
              {busy === "sweep" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
              {t("storage.cleanup")}
            </Button>
          </section>
        </div>

        {form ? (
          <section className="mt-4 rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              {t("storage.limits")}
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <Field
                label={t("storage.maxFile")}
                value={form.maxFileGb}
                suffix="GB"
                step={0.5}
                onChange={(value) => setForm({ ...form, maxFileGb: value })}
              />
              <Field
                label={t("storage.maxProject")}
                value={form.maxProjectGb}
                suffix="GB"
                step={1}
                onChange={(value) => setForm({ ...form, maxProjectGb: value })}
              />
              <Field
                label={t("storage.maxOutput")}
                value={form.maxOutputGb}
                suffix="GB"
                step={0.5}
                onChange={(value) => setForm({ ...form, maxOutputGb: value })}
              />
              <Field
                label={t("storage.maxFiles")}
                value={form.maxFiles}
                onChange={(value) => setForm({ ...form, maxFiles: value })}
              />
              <Field
                label={t("storage.partSize")}
                value={form.partSizeMb}
                suffix="MB"
                step={5}
                onChange={(value) => setForm({ ...form, partSizeMb: value })}
              />
              <Field
                label={t("storage.signedUrl")}
                value={form.signedUrl}
                suffix="s"
                step={60}
                onChange={(value) => setForm({ ...form, signedUrl: value })}
              />
              <Field
                label={t("storage.retention")}
                value={form.retention}
                suffix="d"
                onChange={(value) => setForm({ ...form, retention: value })}
              />
            </div>

            <p className="mt-4 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              {t("storage.overrides")}
            </p>
            <p className="mt-1 text-[10.5px] leading-relaxed text-muted-foreground">{t("storage.overridesNote")}</p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {[
                ["provider", "storage.provider", "cloudflare_r2"],
                ["bucket", "storage.bucket", "samara-media"],
                ["endpoint", "storage.endpoint", "https://…r2.cloudflarestorage.com"],
                ["region", "storage.region", "auto"],
              ].map(([key, label, placeholder]) => (
                <label key={key} className="block">
                  <span className="text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">{t(label)}</span>
                  <Input
                    value={form[key]}
                    onChange={(event) => setForm({ ...form, [key]: event.target.value })}
                    placeholder={placeholder}
                    className="mt-1 h-8 bg-white/5 text-[12px]"
                  />
                </label>
              ))}
            </div>

            <Button size="sm" className="mt-4 gap-1.5" onClick={persist} disabled={busy === "save"}>
              {busy === "save" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
              {t("storage.save")}
            </Button>
          </section>
        ) : null}

        <section className="mt-4 rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            {t("storage.recentSessions")}
          </p>
          {data.sessions.recent.length ? (
            <ul className="mt-2 space-y-1">
              {data.sessions.recent.map((session) => (
                <li key={session.id} className="flex items-center gap-2 text-[10.5px] text-muted-foreground">
                  <span className="min-w-0 flex-1 truncate text-foreground/80">{session.name || session.key}</span>
                  <span className="shrink-0">{session.origin}</span>
                  <span className="shrink-0 mono-num">{formatBytes(session.size_bytes)}</span>
                  <span className="w-16 shrink-0 text-right">{session.status}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-[11px] text-muted-foreground">{t("common.none")}</p>
          )}
        </section>
      </div>
    </AppShell>
  );
}