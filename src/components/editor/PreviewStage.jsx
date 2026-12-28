import { useEffect, useMemo, useRef } from "react";
import { Film } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const PRESET_STYLE = {
  "clean-title": { fontWeight: 700, letterSpacing: "-0.01em" },
  poster: { fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em", background: "#0b0b0c", padding: "0.35em 0.6em" },
  "outline-pill": { fontWeight: 600, background: "rgba(0,0,0,0.55)", borderRadius: "999px", padding: "0.3em 0.9em" },
  "lower-third": { fontWeight: 600, background: "rgba(0,0,0,0.66)", borderLeft: "0.18em solid #d8a25f", padding: "0.35em 0.7em" },
  "speaker-card": { fontWeight: 500, background: "rgba(255,255,255,0.12)", padding: "0.35em 0.7em", borderRadius: "0.25em" },
  cinematic: { fontWeight: 400, textTransform: "uppercase", letterSpacing: "0.18em", textShadow: "0 0.05em 0.4em rgba(0,0,0,0.8)" },
  quote: { fontStyle: "italic", fontWeight: 400, textShadow: "0 0.05em 0.3em rgba(0,0,0,0.7)" },
  neon: { fontWeight: 700, color: "#f6d9b0", textShadow: "0 0 0.35em rgba(216,162,95,0.9)" },
  "headline-stack": { fontWeight: 800, textTransform: "uppercase", lineHeight: 0.95 },
  "breaking-update": { fontWeight: 700, textTransform: "uppercase", background: "#b3261e", padding: "0.25em 0.6em", letterSpacing: "0.04em" },
  "event-card": { fontWeight: 600, border: "0.08em solid rgba(255,255,255,0.75)", padding: "0.35em 0.8em" },
  "launch-stack": { fontWeight: 700, textTransform: "uppercase", borderBottom: "0.1em solid #d8a25f", paddingBottom: "0.1em" },
  badge: { fontWeight: 600, fontSize: "0.75em", background: "#d8a25f", color: "#141210", borderRadius: "999px", padding: "0.15em 0.6em" },
};

function activeAt(items, frame) {
  return items.filter((item) => item.from <= frame && item.from + item.durationInFrames > frame);
}

function gain(db) {
  return Math.pow(10, (Number(db) || 0) / 20);
}

export default function PreviewStage({ timeline, mediaUrls, currentFrame, fps, playing }) {
  const { t } = useI18n();
  const videoRef = useRef(null);
  const audioRef = useRef(null);
  const canvas = timeline?.samara?.canvas ?? { width: 1920, height: 1080 };
  const tracks = timeline?.tracks ?? [];
  const items = timeline?.items ?? [];

  const { videoItem, audioItem, textItems, videoTrack, audioTrack } = useMemo(() => {
    const visibleVideoTracks = tracks
      .filter((track) => track.visible !== false && track.kind !== "audio")
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    const videoTrackIds = new Set(visibleVideoTracks.map((track) => track.id));
    const active = activeAt(items, currentFrame);
    const visual = active
      .filter((item) => videoTrackIds.has(item.trackId) && (item.type === "video" || item.type === "image"))
      .sort((a, b) => {
        const orderA = tracks.find((track) => track.id === a.trackId)?.order ?? 0;
        const orderB = tracks.find((track) => track.id === b.trackId)?.order ?? 0;
        return orderA - orderB;
      });
    const audioTracks = tracks.filter((track) => track.kind === "audio" && track.visible !== false);
    const audioTrackIds = new Set(audioTracks.map((track) => track.id));
    const audible = active.find((item) => audioTrackIds.has(item.trackId) && item.type === "audio");
    return {
      videoItem: visual[0] ?? null,
      audioItem: audible ?? null,
      textItems: active.filter((item) => item.type === "text"),
      videoTrack: visual[0] ? tracks.find((track) => track.id === visual[0].trackId) : null,
      audioTrack: audible ? tracks.find((track) => track.id === audible.trackId) : null,
    };
  }, [tracks, items, currentFrame]);

  const videoUrl = videoItem?.mediaId ? mediaUrls[videoItem.mediaId] : null;
  const audioUrl = audioItem?.mediaId ? mediaUrls[audioItem.mediaId] : null;

  // The editor owns the playhead; the media element follows it.
  useEffect(() => {
    const element = videoRef.current;
    if (!element || !videoItem) return;
    const sourceFps = videoItem.sourceFps || fps;
    const target = ((videoItem.sourceStart ?? 0) + (currentFrame - videoItem.from) * (videoItem.speed || 1)) / sourceFps;
    if (Math.abs(element.currentTime - target) > 0.16) {
      try {
        element.currentTime = Math.max(0, target);
      } catch {
        /* seeking before metadata */
      }
    }
    element.playbackRate = videoItem.speed || 1;
    if (playing && element.paused) element.play().catch(() => {});
    if (!playing && !element.paused) element.pause();
  }, [videoItem, currentFrame, playing, fps]);

  useEffect(() => {
    const element = audioRef.current;
    if (!element || !audioItem) return;
    const sourceFps = audioItem.sourceFps || fps;
    const target = ((audioItem.sourceStart ?? 0) + (currentFrame - audioItem.from) * (audioItem.speed || 1)) / sourceFps;
    if (Math.abs(element.currentTime - target) > 0.3) {
      try {
        element.currentTime = Math.max(0, target);
      } catch {
        /* seeking before metadata */
      }
    }
    element.volume = Math.max(0, Math.min(1, gain(audioItem.volume) * gain(audioTrack?.volume)));
    if (playing && element.paused) element.play().catch(() => {});
    if (!playing && !element.paused) element.pause();
  }, [audioItem, audioTrack, currentFrame, playing, fps]);

  const stageStyle = {
    aspectRatio: `${canvas.width} / ${canvas.height}`,
    containerType: "inline-size",
    maxHeight: "100%",
    maxWidth: "100%",
    width: "100%",
    backgroundColor: canvas.backgroundColor || "#000",
  };

  return (
    <div className="flex min-h-0 flex-1 items-center justify-center p-4">
      <div className="relative overflow-hidden rounded-sm bg-black shadow-[0_20px_60px_-30px_rgba(0,0,0,0.9)]" style={stageStyle}>
        {videoUrl ? (
          <video
            ref={videoRef}
            src={videoUrl}
            className="absolute inset-0 h-full w-full object-cover"
            style={{
              opacity: videoItem?.transform?.opacity ?? 1,
              transform: videoItem?.transform
                ? `translate(${((videoItem.transform.x ?? 0) / canvas.width) * 100}%, ${((videoItem.transform.y ?? 0) / canvas.height) * 100}%) rotate(${videoItem.transform.rotation ?? 0}deg) scale(${(videoItem.transform.width ?? canvas.width) / canvas.width})`
                : undefined,
              clipPath: videoItem?.crop
                ? `inset(${(videoItem.crop.top ?? 0) * 100}% ${(videoItem.crop.right ?? 0) * 100}% ${(videoItem.crop.bottom ?? 0) * 100}% ${(videoItem.crop.left ?? 0) * 100}%)`
                : undefined,
            }}
            playsInline
            muted
          />
        ) : (
          <div className="absolute inset-0 grid place-items-center bg-[#08080a]">
            <div className="flex flex-col items-center gap-2 text-white/25">
              <Film className="h-6 w-6" strokeWidth={1.25} />
              <span className="text-[11px]">{t("editor.empty.timeline")}</span>
            </div>
          </div>
        )}

        {textItems.map((item) => {
          const span = item.textSpans?.[0] ?? {};
          const preset = PRESET_STYLE[item.textStylePresetId] ?? {};
          const size = span.fontSize || Math.round(canvas.width * 0.045);
          const vertical = item.textVerticalAlign === "top" ? "14%" : item.textVerticalAlign === "bottom" ? "82%" : "50%";
          const horizontal =
            item.textAlign === "left" ? "justify-start text-left pl-[6%]" : item.textAlign === "right" ? "justify-end text-right pr-[6%]" : "justify-center text-center";
          return (
            <div
              key={item.id}
              className={cn("pointer-events-none absolute inset-x-0 flex px-0", horizontal)}
              style={{ top: vertical, transform: "translateY(-50%)" }}
            >
              <span
                className="max-w-[88%] whitespace-pre-wrap leading-tight"
                style={{
                  fontFamily: span.fontFamily || "inherit",
                  fontWeight: span.fontWeight || 600,
                  fontStyle: span.fontStyle || "normal",
                  color: span.color || "#fff",
                  fontSize: `${(size / canvas.width) * 100}cqw`,
                  ...preset,
                }}
              >
                {item.text || ""}
              </span>
            </div>
          );
        })}

        {audioUrl ? <audio ref={audioRef} src={audioUrl} preload="auto" className="hidden" /> : null}
      </div>
    </div>
  );
}