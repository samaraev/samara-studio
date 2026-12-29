import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Loader2, Upload, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { registerMedia } from "@/lib/server-fns";
import { track } from "@/lib/marketing/analytics";
import { getUploadLimits } from "@/lib/storage-fns";
import { analyseMedia } from "@/lib/media/analysis";
import { uploadFileDirect } from "@/lib/upload/direct-upload";
import { formatBytes } from "@/lib/storage/limits";
import { checkSource, sourcePolicy } from "@/lib/clips/requirements";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const POLICY = sourcePolicy();
const CONCURRENCY = POLICY.maxConcurrentUploads;

async function runPool(items, concurrency, worker) {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      await worker(items[index]);
    }
  });
  await Promise.all(runners);
}

// ensureProject lets the create flow create the project only when the first file is chosen.
// onAsset reports each registered source, so the settings panel can appear the moment one is ready.
export default function MediaUploader({ projectId, onUploaded, onAsset, ensureProject }) {
  const { t } = useI18n();
  const inputRef = useRef(null);
  const register = useServerFn(registerMedia);
  const loadLimits = useServerFn(getUploadLimits);
  const [limits, setLimits] = useState(null);
  const [queue, setQueue] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadLimits()
      .then((value) => {
        if (!cancelled) setLimits(value);
      })
      .catch(() => {
        if (!cancelled) setLimits(null);
      });
    return () => {
      cancelled = true;
    };
  }, [loadLimits]);

  const update = useCallback(
    (id, patch) => setQueue((previous) => previous.map((item) => (item.id === id ? { ...item, ...patch } : item))),
    [],
  );

  const handleFiles = async (files) => {
    const list = Array.from(files ?? []).filter(
      (file) => file.type.startsWith("video") || file.type.startsWith("audio"),
    );
    if (!list.length) return;
    setBusy(true);

    await runPool(list, CONCURRENCY, async (file) => {
      const id = `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 6)}`;
      setQueue((previous) => [...previous, { id, name: file.name, size: file.size, stage: "probing", progress: 0 }]);
      try {
        const targetProjectId = projectId ?? (await ensureProject?.(file));
        if (!targetProjectId) throw new Error(t("project.new.failed"));
        const analysis = await analyseMedia(file, (stage) => update(id, { stage }));

        // Checked here as well as on the server, so a clip that breaks a rule is refused before
        // it is uploaded rather than after the bytes have crossed the network.
        const verdict = checkSource({
          mime: file.type,
          sizeBytes: file.size,
          durationSeconds: analysis.duration,
          width: analysis.width,
          height: analysis.height,
          kind: analysis.kind,
        });
        if (!verdict.ok) {
          update(id, { stage: "error", error: verdict.message });
          toast.error(verdict.message);
          return;
        }

        update(id, { stage: "uploading" });

        let asset = null;
        if (limits?.storageConfigured) {
          // Direct to the private bucket: no size ceiling from the app, real progress, resumable.
          asset = await uploadFileDirect({
            projectId: targetProjectId,
            file,
            probe: analysis,
            onStage: (stage) => update(id, { stage }),
            onProgress: (loaded) => update(id, { progress: Math.min(100, Math.round((loaded / file.size) * 100)) }),
          });
        } else {
          // Small-file fallback while the bucket is not configured. Large files cannot go here.
          if (file.size > 90 * 1024 * 1024) {
            throw new Error(
              t("upload.storageOff"),
            );
          }
          const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
          asset = await register({
            data: {
              projectId: targetProjectId,
              name: file.name,
              kind: analysis.kind,
              file_uri,
              mime_type: file.type,
              size_bytes: file.size,
              duration_seconds: analysis.duration,
              width: analysis.width,
              height: analysis.height,
              fps: 30,
              waveform: analysis.waveform,
              silences: analysis.silences,
              scene_cuts: analysis.scene_cuts,
            },
          });
        }

        update(id, { stage: "done", progress: 100 });
        toast.success(t("toast.mediaAdded"));
        if (asset) onAsset?.(asset);
        if (asset) track("video_upload_complete", { kind: asset.kind ?? "video" });
      } catch (error) {
        update(id, { stage: "error", error: error?.message });
        toast.error(error?.message || t("toast.mediaFailed"));
      }
    });

    setBusy(false);
    onUploaded?.();
  };

  return (
    <div>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={busy}
        className={cn(
          "flex w-full flex-col items-center gap-1.5 rounded-lg border border-dashed p-5 text-center transition-colors",
          busy
            ? "border-primary/40 bg-primary/[0.05]"
            : "border-[hsl(var(--border))] hover:border-white/30 hover:bg-white/[0.02]",
        )}
      >
        {busy ? (
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
        ) : (
          <Upload className="h-5 w-5 text-muted-foreground" strokeWidth={1.5} />
        )}
        <span className="text-[12.5px] font-medium">
          {busy ? t("project.detail.uploading") : t("project.detail.upload")}
        </span>
        <span className="max-w-sm text-[10.5px] leading-relaxed text-muted-foreground">
          {t("project.detail.uploadHint")}
        </span>
        {limits ? (
          <span className="text-[10px] text-muted-foreground/80 mono-num">
            {t("upload.limits", {
              file: formatBytes(limits.maxFileBytes),
              total: formatBytes(limits.maxProjectBytes),
              count: limits.maxFilesPerProject,
            })}
          </span>
        ) : null}
        <span className="text-[10px] text-muted-foreground/70 mono-num">
          {t("upload.policy", {
            size: POLICY.maxFileLabel,
            minutes: POLICY.maxDurationMinutes,
            clips: POLICY.maxClipsPerProject,
            short: POLICY.minShortSide,
          })}
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="video/*,audio/*"
        multiple
        className="hidden"
        onChange={(event) => {
          handleFiles(event.target.files);
          event.target.value = "";
        }}
      />

      {limits && !limits.storageConfigured ? (
        <p className="mt-2 flex items-start gap-1.5 rounded border border-amber-400/20 bg-amber-400/[0.06] px-2.5 py-2 text-[10.5px] leading-relaxed text-amber-100/85">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
          {t("upload.storageOff")}
        </p>
      ) : null}

      {queue.length ? (
        <ul className="mt-2 space-y-1.5">
          {queue.map((item) => (
            <li key={item.id} className="rounded border hairline bg-white/[0.02] px-2 py-1.5">
              <div className="flex items-center gap-2 text-[10.5px] text-muted-foreground">
                {item.stage === "done" ? (
                  <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-400" />
                ) : item.stage === "error" ? (
                  <X className="h-3 w-3 shrink-0 text-red-400" />
                ) : (
                  <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                )}
                <span className="min-w-0 flex-1 truncate text-foreground/85">{item.name}</span>
                <span className="shrink-0 mono-num">{formatBytes(item.size)}</span>
                <span className="w-14 shrink-0 text-right mono-num">
                  {item.stage === "error" ? "—" : `${item.progress ?? 0}%`}
                </span>
              </div>
              {item.stage === "error" ? (
                <p className="mt-1 pl-5 text-[10px] leading-relaxed text-red-300/80">{item.error}</p>
              ) : item.stage !== "done" ? (
                <div className="mt-1 ml-5 h-0.5 overflow-hidden rounded bg-white/8">
                  <div className="h-full bg-primary/70" style={{ width: `${item.progress ?? 0}%` }} />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}