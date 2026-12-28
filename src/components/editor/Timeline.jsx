import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { loadFilmstrip, getCachedFilmstrip } from "@/lib/media/filmstrip";
import { transitionFor } from "@/lib/editor/model";
import { cn } from "@/lib/utils";

const ROW_HEIGHT = 62;
const HEADER_WIDTH = 168;
const RULER_HEIGHT = 26;

function useAssetFrames(mediaId, url) {
  const [frames, setFrames] = useState(() => getCachedFilmstrip(mediaId) ?? []);
  useEffect(() => {
    if (!mediaId || !url) return undefined;
    const cached = getCachedFilmstrip(mediaId);
    if (cached?.length) {
      setFrames(cached);
      return undefined;
    }
    let cancelled = false;
    loadFilmstrip(mediaId, url).then((result) => {
      if (!cancelled) setFrames(result ?? []);
    });
    return () => {
      cancelled = true;
    };
  }, [mediaId, url]);
  return frames;
}

function Waveform({ peaks, width, height, color }) {
  if (!peaks?.length) return null;
  const step = Math.max(1, Math.floor(peaks.length / Math.max(24, width / 2)));
  const bars = [];
  for (let i = 0; i < peaks.length; i += step) bars.push(peaks[i]);
  const barWidth = width / bars.length;
  return (
    <svg width={width} height={height} className="absolute inset-0 opacity-80" preserveAspectRatio="none">
      {bars.map((peak, index) => {
        const barHeight = Math.max(1, peak * height);
        return (
          <rect
            key={index}
            x={index * barWidth}
            y={(height - barHeight) / 2}
            width={Math.max(1, barWidth - 0.6)}
            height={barHeight}
            fill={color}
          />
        );
      })}
    </svg>
  );
}

function TrackHeader({ track, onToggle }) {
  const { t } = useI18n();
  const isAudio = track.kind === "audio";
  return (
    <div
      className="sticky left-0 z-20 flex shrink-0 flex-col justify-center gap-1 border-b hairline bg-[hsl(var(--surface-2))] px-2"
      style={{ width: HEADER_WIDTH, height: ROW_HEIGHT }}
    >
      <div className="flex items-center justify-between gap-1">
        <span className="flex items-center gap-1.5 truncate text-[11px] font-medium text-foreground/85">
          <span
            className={cn(
              "h-1.5 w-1.5 rounded-full",
              isAudio ? "bg-[hsl(var(--track-audio))]" : "bg-[hsl(var(--track-video))]",
            )}
          />
          {track.name}
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            title={track.visible === false ? t("editor.hidden") : t("editor.locked")}
            onClick={() => onToggle(track.id, "visible")}
            className={cn("rounded px-1 py-0.5 text-[9px] uppercase", track.visible === false ? "text-primary" : "text-white/40 hover:text-white/70")}
          >
            {track.visible === false ? "off" : "vis"}
          </button>
          <button
            type="button"
            onClick={() => onToggle(track.id, "locked")}
            className={cn("rounded px-1 py-0.5 text-[9px] uppercase", track.locked ? "text-primary" : "text-white/40 hover:text-white/70")}
          >
            {track.locked ? "lock" : "free"}
          </button>
          <button
            type="button"
            onClick={() => onToggle(track.id, "muted")}
            className={cn("rounded px-1 py-0.5 text-[9px] uppercase", track.muted ? "text-primary" : "text-white/40 hover:text-white/70")}
          >
            {track.muted ? "mute" : "snd"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Timeline({
  timeline,
  fps,
  currentFrame,
  onSeek,
  selectedId,
  onSelect,
  operations,
  mediaUrls,
  zoom,
  ripple,
}) {
  const { t, formatTimecode } = useI18n();
  const scrollRef = useRef(null);
  const pxPerFrame = 0.9 * zoom;
  const tracks = [...(timeline?.tracks ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const durationFrames = Math.max(
    fps * 8,
    ...(timeline?.items ?? []).map((item) => item.from + item.durationInFrames),
  );
  const contentWidth = durationFrames * pxPerFrame + 320;

  const drag = useRef(null);
  const ghostRef = useRef(null);
  const [ghost, setGhost] = useState(null);

  useEffect(() => {
    const handleMove = (event) => {
      const state = drag.current;
      if (!state) return;
      const deltaX = event.clientX - state.startX;
      const deltaY = event.clientY - state.startY;
      const deltaFrames = Math.round(deltaX / pxPerFrame);
      const rowDelta = Math.round(deltaY / ROW_HEIGHT);
      const trackIndex = Math.max(0, Math.min(tracks.length - 1, state.trackIndex + rowDelta));
      const next = {
        itemId: state.itemId,
        mode: state.mode,
        deltaFrames,
        targetTrackId: tracks[trackIndex]?.id ?? state.trackId,
      };
      ghostRef.current = next;
      setGhost(next);
    };
    const handleUp = () => {
      const state = drag.current;
      const current = ghostRef.current;
      drag.current = null;
      ghostRef.current = null;
      setGhost(null);
      if (!state || !current) return;
      const item = (timeline.items ?? []).find((candidate) => candidate.id === state.itemId);
      if (!item) return;
      if (current.mode === "move") {
        operations.move(
          item.id,
          { trackId: current.targetTrackId, from: Math.max(0, item.from + current.deltaFrames) },
          { ripple },
        );
      } else if (current.mode === "trim-start") {
        operations.trim(item.id, "start", current.deltaFrames);
      } else if (current.mode === "trim-end") {
        operations.trim(item.id, "end", current.deltaFrames);
      }
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [pxPerFrame, tracks, timeline, operations, ripple]);

  const startDrag = (event, item, mode, trackIndex) => {
    if (event.button !== 0) return;
    const track = timeline.tracks.find((candidate) => candidate.id === item.trackId);
    if (track?.locked) return;
    event.stopPropagation();
    onSelect(item.id);
    drag.current = {
      itemId: item.id,
      mode,
      startX: event.clientX,
      startY: event.clientY,
      trackId: item.trackId,
      trackIndex,
    };
  };

  const seekFromEvent = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const frame = (event.clientX - rect.left) / pxPerFrame;
    onSeek(Math.max(0, frame));
  };

  const secondStep = pxPerFrame * fps < 44 ? 5 : 1;
  const ticks = [];
  for (let frame = 0; frame <= durationFrames; frame += fps * secondStep) {
    ticks.push(frame);
  }

  return (
    <div className="flex h-full min-h-0 flex-col border-t hairline bg-[hsl(var(--surface-1))]">
      <div className="flex h-8 shrink-0 items-center gap-3 border-b hairline px-3 text-[11px] text-muted-foreground">
        <span className="font-medium uppercase tracking-[0.14em]">{t("editor.tracks")}</span>
        <span className="mono-num">{formatTimecode(currentFrame, fps)}</span>
        <span className="mono-num opacity-60">{formatTimecode(durationFrames, fps)}</span>
        <button
          type="button"
          onClick={() => operations.addTrack("video")}
          className="ml-auto rounded px-1.5 py-0.5 hover:bg-white/5 hover:text-foreground"
        >
          + {t("editor.track.video")}
        </button>
        <button
          type="button"
          onClick={() => operations.addTrack("audio")}
          className="rounded px-1.5 py-0.5 hover:bg-white/5 hover:text-foreground"
        >
          + {t("editor.track.audio")}
        </button>
      </div>

      <div ref={scrollRef} className="relative min-h-0 flex-1 overflow-auto scroll-thin no-select">
        <div className="relative" style={{ width: contentWidth + HEADER_WIDTH }}>
          <div
            className="sticky top-0 z-30 flex border-b hairline bg-[hsl(var(--surface-1))]"
            style={{ height: RULER_HEIGHT }}
          >
            <div className="sticky left-0 z-10 shrink-0 border-r hairline bg-[hsl(var(--surface-1))]" style={{ width: HEADER_WIDTH }} />
            <div className="relative flex-1 cursor-text" onPointerDown={seekFromEvent}>
              {ticks.map((frame) => (
                <div
                  key={frame}
                  className="absolute top-0 h-full border-l border-white/8 pl-1 text-[9px] text-white/35 mono-num"
                  style={{ left: frame * pxPerFrame }}
                >
                  {formatTimecode(frame, fps).slice(0, 5)}
                </div>
              ))}
            </div>
          </div>

          {tracks.map((track, trackIndex) => {
            const items = (timeline.items ?? []).filter((item) => item.trackId === track.id);
            return (
              <div key={track.id} className="flex border-b hairline" style={{ height: ROW_HEIGHT }}>
                <TrackHeader track={track} onToggle={operations.toggleTrack} />
                <div
                  className="relative flex-1 bg-[hsl(var(--surface-2))]/40"
                  onPointerDown={(event) => {
                    if (event.target === event.currentTarget) {
                      onSelect(null);
                      seekFromEvent(event);
                    }
                  }}
                >
                  {items.map((item) => {
                    const isGhost = ghost?.itemId === item.id;
                    const offset = isGhost && ghost.mode === "move" ? ghost.deltaFrames : 0;
                    const trimStart = isGhost && ghost.mode === "trim-start" ? ghost.deltaFrames : 0;
                    const trimEnd = isGhost && ghost.mode === "trim-end" ? ghost.deltaFrames : 0;
                    const left = (item.from + offset + trimStart) * pxPerFrame;
                    const width = Math.max(6, (item.durationInFrames - trimStart + trimEnd) * pxPerFrame);
                    const selected = selectedId === item.id;
                    const transition = transitionFor(timeline, item.id);
                    return (
                      <ClipView
                        key={item.id}
                        item={item}
                        left={left}
                        width={width}
                        selected={selected}
                        muted={track.muted}
                        hidden={track.visible === false}
                        mediaUrl={item.mediaId ? mediaUrls[item.mediaId] : null}
                        transition={transition}
                        onPointerDownBody={(event) => startDrag(event, item, "move", trackIndex)}
                        onPointerDownStart={(event) => startDrag(event, item, "trim-start", trackIndex)}
                        onPointerDownEnd={(event) => startDrag(event, item, "trim-end", trackIndex)}
                        onDoubleClick={() => onSeek(item.from)}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}

          {!tracks.length ? (
            <div className="p-6 text-[12px] text-muted-foreground">{t("editor.empty.timelineBody")}</div>
          ) : null}

          <div
            className="pointer-events-none absolute top-0 z-40 h-full w-px bg-primary"
            style={{ left: HEADER_WIDTH + currentFrame * pxPerFrame }}
          >
            <div className="absolute -left-[5px] top-0 h-2.5 w-2.5 rotate-45 bg-primary" />
          </div>
        </div>
      </div>
    </div>
  );
}

function ClipView({
  item,
  left,
  width,
  selected,
  muted,
  hidden,
  mediaUrl,
  transition,
  onPointerDownBody,
  onPointerDownStart,
  onPointerDownEnd,
  onDoubleClick,
}) {
  const pointerEnd = onPointerDownEnd;
  const frames = useAssetFrames(item.mediaId, mediaUrl);
  const isAudio = item.type === "audio";
  const isText = item.type === "text";
  const label = item.label || item.text || "Clip";
  const accent = isAudio
    ? "hsl(var(--track-audio))"
    : isText
      ? "hsl(var(--track-text))"
      : "hsl(var(--track-video))";

  return (
    <div
      data-clip-id={item.id}
      className={cn(
        "absolute top-1 overflow-hidden rounded border text-[10.5px] shadow-sm transition-shadow",
        selected ? "border-primary ring-1 ring-primary/60" : "border-black/40 hover:border-white/40",
        hidden && "opacity-40",
      )}
      style={{ left, width, height: ROW_HEIGHT - 8, background: `hsl(from ${accent} h s l / 0.55)` }}
      onPointerDown={onPointerDownBody}
      onDoubleClick={onDoubleClick}
    >
      <div className="absolute inset-0" style={{ backgroundColor: accent, opacity: 0.55 }} />
      {!isAudio && !isText && frames.length ? (
        <div className="absolute inset-0 flex opacity-70">
          {frames.slice(0, 6).map((frame, index) =>
            frame ? (
              <img key={index} src={frame} alt="" className="h-full min-w-0 flex-1 object-cover" draggable={false} />
            ) : null,
          )}
        </div>
      ) : null}
      {isAudio && item.waveformData?.length ? (
        <Waveform
          peaks={item.waveformData}
          width={Math.max(4, width)}
          height={ROW_HEIGHT - 8}
          color="rgba(255,255,255,0.55)"
        />
      ) : null}
      <div className="absolute inset-x-0 top-0 flex items-center gap-1 bg-black/45 px-1 py-[1px] backdrop-blur-[1px]">
        {isText ? <span className="text-[8px] font-bold text-primary">T</span> : null}
        <span className="truncate text-[10px] text-white/90">{label}</span>
        {muted && isAudio ? <span className="ml-auto text-[8px] text-red-300">M</span> : null}
        {transition ? (
          <span className="ml-auto rounded bg-primary/25 px-1 text-[8px] text-primary">x</span>
        ) : null}
      </div>
      <div
        className="absolute left-0 top-0 h-full w-1.5 cursor-ew-resize bg-white/15 hover:bg-primary/70"
        onPointerDown={onPointerDownStart}
      />
      <div
        className="absolute right-0 top-0 h-full w-1.5 cursor-ew-resize bg-white/15 hover:bg-primary/70"
        onPointerDown={pointerEnd}
      />
      <div className="absolute bottom-0 left-1 right-1 truncate text-[8.5px] text-white/55">
        {Math.round((item.durationInFrames / 30) * 10) / 10}s
        {item.speed && item.speed !== 1 ? ` · ${item.speed}x` : ""}
      </div>
    </div>
  );
}