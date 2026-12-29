import { Download, Film, Maximize2 } from "lucide-react";
import { range } from "./format";

const ASPECT = {
  "16:9": "aspect-video",
  "9:16": "aspect-[9/16] max-h-[560px] mx-auto",
  "1:1": "aspect-square max-h-[520px] mx-auto",
  "4:5": "aspect-[4/5] max-h-[540px] mx-auto",
};

export default function ProposalPreview({ project, previewUrl, simulated, stats, t, onDownload }) {
  return (
    <section className="rounded-lg border hairline bg-[hsl(var(--surface-1))] p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
          {t("review.preview.title")}
        </h2>
        {previewUrl ? (
          <div className="flex items-center gap-3">
            <a
              href={previewUrl}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
            >
              <Maximize2 className="h-3 w-3" /> {t("review.preview.fullscreen")}
            </a>
            <a
              href={previewUrl}
              download
              onClick={onDownload}
              className="flex items-center gap-1 text-[11px] text-primary hover:underline"
            >
              <Download className="h-3 w-3" /> {t("review.preview.download")}
            </a>
          </div>
        ) : null}
      </div>

      {previewUrl ? (
        <div className="overflow-hidden rounded border hairline bg-black">
          <video
            src={previewUrl}
            controls
            playsInline
            className={`w-full bg-black object-contain ${ASPECT[project?.aspect_ratio] ?? "aspect-video"}`}
          />
          <p className="border-t hairline px-2 py-1.5 text-[10.5px] text-muted-foreground">
            {simulated ? t("review.preview.simulated") : t("review.preview.final")}
          </p>
        </div>
      ) : (
        <div className="grid place-items-center rounded border border-dashed hairline px-4 py-10 text-center">
          <div>
            <Film className="mx-auto h-5 w-5 text-muted-foreground" />
            <p className="mx-auto mt-2 max-w-sm text-[11.5px] leading-relaxed text-muted-foreground">
              {t("review.preview.pending")}
            </p>
            {stats ? (
              <p className="mt-2 text-[11px] text-foreground/70 mono-num">
                {range(0, stats.output_seconds)} · {stats.kept_count} × · {project?.aspect_ratio}
              </p>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}