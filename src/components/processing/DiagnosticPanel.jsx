import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { FileAudio, Loader2, Upload } from "lucide-react";
import { base44 } from "@/api/base44Client";
import StatusBadge from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { queueDiagnosticJob } from "@/lib/server-fns";
import { useI18n } from "@/lib/i18n";

// One short audio file in, one transcript out. It proves the local Whisper path without
// touching a customer project, and it never leaves the machine for transcription.
export default function DiagnosticPanel({ jobs, onQueued }) {
  const { t } = useI18n();
  const queue = useServerFn(queueDiagnosticJob);
  const input = useRef(null);
  const [busy, setBusy] = useState("");
  const [opening, setOpening] = useState("");

  const latest = jobs?.[0] ?? null;
  const active = latest && !["completed", "failed", "cancelled"].includes(latest.status);

  const start = async (file) => {
    if (!file) return;
    setBusy("upload");
    try {
      const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
      await queue({
        data: {
          name: file.name,
          file_uri,
          mime_type: file.type || "audio/mpeg",
          size_bytes: file.size,
        },
      });
      toast.success(t("processing.diagnosticQueued"));
      onQueued?.();
    } catch (failure) {
      toast.error(failure?.message || t("toast.jobFailed"));
    } finally {
      setBusy("");
      if (input.current) input.current.value = "";
    }
  };

  const openTranscript = async () => {
    setOpening("open");
    try {
      const { signed_url } = await base44.integrations.Core.CreateFileSignedUrl({
        file_uri: latest.result_uri,
        expires_in: 600,
      });
      window.open(signed_url, "_blank", "noopener");
    } catch (failure) {
      toast.error(failure?.message || t("toast.jobFailed"));
    } finally {
      setOpening("");
    }
  };

  return (
    <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
      <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {t("processing.diagnostic")}
      </h2>
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{t("processing.diagnosticNote")}</p>

      <input
        ref={input}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(event) => start(event.target.files?.[0])}
      />
      <Button
        size="sm"
        variant="secondary"
        className="mt-2 w-full gap-1.5"
        disabled={busy === "upload" || Boolean(active)}
        onClick={() => input.current?.click()}
      >
        {busy === "upload" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
        {busy === "upload" ? t("processing.diagnosticUploading") : t("processing.diagnosticStart")}
      </Button>

      {!latest ? (
        <p className="mt-3 text-[11px] text-muted-foreground">{t("processing.diagnosticNone")}</p>
      ) : (
        <div className="mt-3 rounded-md border hairline bg-white/[0.02] p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5 text-[11px]">
              <FileAudio className="h-3 w-3 shrink-0 text-muted-foreground" />
              <span className="truncate">{latest.payload?.media?.[0]?.name || t("processing.diagnosticLabel")}</span>
            </span>
            <StatusBadge status={latest.status} />
          </div>
          <div className="mt-1.5 h-1 w-full overflow-hidden rounded bg-white/8">
            <div
              className="h-full rounded bg-primary/70 transition-[width]"
              style={{ width: `${Math.max(2, Math.min(100, latest.progress ?? 0))}%` }}
            />
          </div>
          <p className="mt-1 text-[10.5px] text-muted-foreground">
            {latest.stage || latest.status} · {latest.worker_id || "—"}
          </p>
          {latest.message ? <p className="mt-1 text-[10.5px] text-foreground/70">{latest.message}</p> : null}
          {latest.error ? <p className="mt-1 text-[10.5px] text-red-300/80">{latest.error}</p> : null}

          {latest.result_transcript ? (
            <div className="mt-2">
              <p className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                {t("processing.diagnosticTranscript")}
              </p>
              <pre className="scroll-thin mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-words rounded bg-black/30 p-2 text-[10.5px] leading-relaxed text-foreground/80">
                {latest.result_transcript}
              </pre>
            </div>
          ) : null}

          {latest.result_uri ? (
            <Button
              size="sm"
              variant="ghost"
              className="mt-1.5 h-7 gap-1 px-2 text-[10.5px] text-muted-foreground"
              disabled={opening === "open"}
              onClick={openTranscript}
            >
              {opening === "open" ? <Loader2 className="h-3 w-3 animate-spin" /> : <FileAudio className="h-3 w-3" />}
              {t("processing.diagnosticOpen")}
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}