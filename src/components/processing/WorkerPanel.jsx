import { Circle, Cpu, HardDrive, MemoryStick, PauseCircle, PlayCircle, Server } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";

function Row({ label, value, mono }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b hairline py-1 last:border-0">
      <span className="shrink-0 text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground">{label}</span>
      <span className={`min-w-0 truncate text-right text-[11.5px] ${mono ? "mono-num" : ""}`}>{value}</span>
    </div>
  );
}

function fmt(value, lang) {
  if (!value) return null;
  return new Date(value).toLocaleString(lang === "ru" ? "ru-RU" : "en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function WorkerPanel({ worker, summary, setup, onTogglePause, busy }) {
  const { t, lang } = useI18n();
  const online = summary?.online === true;
  const paused = summary?.paused === true;
  const status = !worker
    ? t("processing.offline")
    : paused
      ? t("processing.paused")
      : online
        ? worker.status === "busy"
          ? t("processing.busy")
          : t("processing.online")
        : t("processing.offline");

  const modelStatus =
    worker?.model_status === "ok"
      ? t("processing.modelOk")
      : worker?.model_status === "unreachable"
        ? t("processing.modelDown")
        : t("processing.modelUnknown");

  const health = (value) =>
    value === "ok"
      ? t("processing.modelOk")
      : value === "unreachable"
        ? t("processing.modelDown")
        : t("processing.modelUnknown");

  const memory = (used, total) =>
    used && total ? `${Math.round(used)} / ${Math.round(total)} MB` : total ? `${Math.round(total)} MB` : "—";

  return (
    <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            <Server className="h-3.5 w-3.5" strokeWidth={1.6} /> {t("processing.machine")}
          </p>
          <div className="mt-2 flex items-center gap-2">
            <Circle
              className={`h-2 w-2 ${
                !worker || !online
                  ? "fill-white/25 text-white/25"
                  : paused
                    ? "fill-amber-300 text-amber-300"
                    : "fill-emerald-400 text-emerald-400"
              }`}
            />
            <span className="text-[14px] font-medium">{status}</span>
          </div>
          <p className="mt-1 text-[11.5px] text-muted-foreground">
            {worker?.machine || worker?.name || "Windows 11 · RTX 5070 Ti · 12 GB VRAM"}
          </p>
        </div>
        <Button
          size="sm"
          variant={paused ? "default" : "secondary"}
          className="gap-1.5"
          disabled={!worker || busy}
          onClick={() => onTogglePause(!paused)}
        >
          {paused ? <PlayCircle className="h-3.5 w-3.5" /> : <PauseCircle className="h-3.5 w-3.5" />}
          {paused ? t("processing.resume") : t("processing.pause")}
        </Button>
      </div>

      <div className="mt-4 grid gap-x-8 gap-y-0 sm:grid-cols-2">
        <div>
          <p className="mb-1 flex items-center gap-1.5 text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">
            <Cpu className="h-3 w-3" /> {t("processing.model")}
          </p>
          <Row label={t("processing.modelId")} value={worker?.model_id || "—"} mono />
          <Row label={t("processing.endpoint")} value={worker?.model_endpoint || "—"} mono />
          <Row label={t("processing.modelOk")} value={`${modelStatus}${worker?.model_latency_ms ? ` · ${worker.model_latency_ms} ms` : ""}`} />
          <Row label={t("processing.workerVersion")} value={worker?.worker_version || "—"} mono />
        </div>
        <div>
          <p className="mb-1 flex items-center gap-1.5 text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">
            <MemoryStick className="h-3 w-3" /> {t("processing.gpu")}
          </p>
          <Row label={t("processing.gpu")} value={worker?.gpu_name || "—"} />
          <Row label={t("processing.vram")} value={memory(worker?.gpu_memory_used_mb, worker?.gpu_memory_total_mb)} mono />
          <Row label={t("processing.ram")} value={memory(worker?.ram_used_mb, worker?.ram_total_mb)} mono />
          <Row
            label={t("processing.cpu")}
            value={worker?.cpu_load_pct != null ? `${Math.round(worker.cpu_load_pct)} %` : "—"}
            mono
          />
          <Row
            label={t("processing.disk")}
            value={worker?.disk_free_gb != null ? `${Math.round(worker.disk_free_gb)} GB` : "—"}
            mono
          />
        </div>
      </div>

      <div className="mt-4 border-t hairline pt-3">
        <p className="mb-1 flex items-center gap-1.5 text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground">
          <HardDrive className="h-3 w-3" /> {t("processing.engines")}
        </p>
        <div className="grid gap-x-8 sm:grid-cols-2">
          <Row label="Transcription" value={worker?.transcription_engine || "—"} />
          <Row label={t("processing.transcriptionStatus")} value={health(worker?.transcription_status)} />
          <Row label="Visual" value={worker?.visual_engine || "—"} />
          <Row label="Rust engine" value={worker?.rust_engine_version || "—"} mono />
          <Row label="FFmpeg" value={worker?.ffmpeg_version || "—"} mono />
          <Row label={t("processing.renderStatus")} value={health(worker?.render_status)} />
          <Row label="EDL" value={worker?.edl_version || "—"} mono />
          <Row label={t("processing.currentJob")} value={worker?.current_job_id || "—"} mono />
          <Row label={t("processing.lastSeen")} value={fmt(worker?.last_seen_at, lang) || t("processing.never")} />
          <Row label={t("processing.lastSuccess")} value={fmt(worker?.last_success_at, lang) || t("processing.never")} />
          <Row label={t("processing.lastRestart")} value={fmt(worker?.last_restart_at, lang) || t("processing.never")} />
          <Row label={t("processing.lastError")} value={worker?.last_error || "—"} />
        </div>
      </div>

      {!setup?.token || !setup?.pin ? (
        <p className="mt-3 rounded border border-amber-400/20 bg-amber-400/[0.06] px-2.5 py-2 text-[11px] leading-relaxed text-amber-100/80">
          {!setup?.token ? t("processing.setupToken") : t("processing.setupPin")}
        </p>
      ) : !online ? (
        <p className="mt-3 rounded border border-amber-400/20 bg-amber-400/[0.06] px-2.5 py-2 text-[11px] leading-relaxed text-amber-100/80">
          {t("processing.offlineNote")}
        </p>
      ) : null}
    </section>
  );
}