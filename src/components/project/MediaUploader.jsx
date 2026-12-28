import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { CheckCircle2, Loader2, Upload } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { registerMedia } from "@/lib/server-fns";
import { analyseMedia } from "@/lib/media/analysis";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const STAGE_LABEL = {
  probing: "metadata",
  waveform: "waveform",
  scenes: "scenes",
  uploading: "uploading",
  saving: "saving",
  done: "done",
  error: "error",
};

const CONCURRENCY = 2;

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

export default function MediaUploader({ projectId, onUploaded }) {
  const { t } = useI18n();
  const inputRef = useRef(null);
  const register = useServerFn(registerMedia);
  const [queue, setQueue] = useState([]);
  const [busy, setBusy] = useState(false);

  const update = (id, patch) =>
    setQueue((previous) => previous.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  const handleFiles = async (files) => {
    const list = Array.from(files ?? []).filter(
      (file) => file.type.startsWith("video") || file.type.startsWith("audio"),
    );
    if (!list.length) return;
    setBusy(true);

    // Two files at a time: the browser analysis is CPU-bound, so more parallel work would only
    // make every file slower while the network sits idle.
    await runPool(list, CONCURRENCY, async (file) => {
      const id = `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 6)}`;
      setQueue((previous) => [...previous, { id, name: file.name, stage: "probing" }]);
      try {
        const analysis = await analyseMedia(file, (stage) => update(id, { stage }));
        update(id, {
          scenes: analysis.scene_cuts?.length ?? 0,
          silences: analysis.silences?.length ?? 0,
          stage: "uploading",
        });

        const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
        update(id, { stage: "saving" });
        await register({
          data: {
            projectId,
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
        update(id, { stage: "done" });
        toast.success(t("toast.mediaAdded"));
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
          busy ? "border-primary/40 bg-primary/[0.05]" : "border-[hsl(var(--border))] hover:border-white/30 hover:bg-white/[0.02]",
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

      {queue.length ? (
        <ul className="mt-2 space-y-1">
          {queue.map((item) => (
            <li key={item.id} className="flex items-center gap-2 text-[10.5px] text-muted-foreground">
              {item.stage === "done" ? (
                <CheckCircle2 className="h-3 w-3 text-emerald-400" />
              ) : item.stage === "error" ? (
                <span className="h-3 w-3 rounded-full bg-red-400/70" />
              ) : (
                <Loader2 className="h-3 w-3 animate-spin" />
              )}
              <span className="truncate">{item.name}</span>
              {item.stage === "done" && (item.scenes || item.silences) ? (
                <span className="shrink-0 text-[10px] text-muted-foreground/70 mono-num">
                  {item.scenes} {t("editor.scenes")} · {item.silences} {t("editor.silences")}
                </span>
              ) : null}
              <span className="ml-auto shrink-0 uppercase tracking-wide">
                {item.stage === "error" ? item.error || STAGE_LABEL.error : STAGE_LABEL[item.stage]}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}