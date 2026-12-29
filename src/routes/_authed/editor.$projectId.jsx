import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { AlertTriangle, Loader2 } from "lucide-react";
import EditorToolbar from "@/components/editor/EditorToolbar";
import MediaPanel from "@/components/editor/MediaPanel";
import PreviewStage from "@/components/editor/PreviewStage";
import Timeline from "@/components/editor/Timeline";
import InspectorPanel from "@/components/editor/InspectorPanel";
import CaptionsPanel from "@/components/editor/CaptionsPanel";
import { useProjectEditor } from "@/hooks/useProjectEditor";
import { queueRenderJob } from "@/lib/server-fns";
import { detectCapabilities } from "@/lib/media/probe";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authed/editor/$projectId")({
  head: () => ({ meta: [{ title: "Timeline — Samara Studio" }] }),
  component: EditorPage,
});

function isTypingTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function EditorPage() {
  const { projectId } = Route.useParams();
  const { t, formatTimecode } = useI18n();
  const editor = useProjectEditor(projectId);
  const queue = useServerFn(queueRenderJob);
  const [zoom, setZoom] = useState(1);
  const [ripple, setRipple] = useState(true);
  const [panel, setPanel] = useState("inspector");
  const [renderBusy, setRenderBusy] = useState(false);
  const capabilities = useMemo(() => detectCapabilities(), []);

  const {
    loading,
    notFound,
    project,
    media,
    mediaUrls,
    timeline,
    selectedId,
    setSelectedId,
    currentFrame,
    seek,
    playing,
    setPlaying,
    duration,
    fps,
    saveState,
    save,
    undo,
    redo,
    canUndo,
    canRedo,
    operations,
  } = editor;

  const splitAtPlayhead = useCallback(() => {
    if (!selectedId) return;
    operations.split(selectedId, currentFrame);
  }, [selectedId, currentFrame, operations]);

  const deleteSelection = useCallback(() => {
    if (selectedId) operations.rippleDelete(selectedId);
  }, [selectedId, operations]);

  useEffect(() => {
    const handler = (event) => {
      if (isTypingTarget(event.target)) return;
      const meta = event.metaKey || event.ctrlKey;
      if (event.code === "Space") {
        event.preventDefault();
        setPlaying(!playing);
        return;
      }
      if (meta && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (meta && event.key.toLowerCase() === "s") {
        event.preventDefault();
        save({ checkpoint: true }).then(() => toast.success(t("toast.saved"))).catch(() => toast.error(t("toast.saveFailed")));
        return;
      }
      if (!meta && event.key.toLowerCase() === "s") {
        event.preventDefault();
        splitAtPlayhead();
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        deleteSelection();
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        seek(currentFrame - (event.shiftKey ? fps : 1));
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        seek(currentFrame + (event.shiftKey ? fps : 1));
        return;
      }
      if (event.key === "+" || event.key === "=") setZoom((value) => Math.min(8, value + 0.25));
      if (event.key === "-") setZoom((value) => Math.max(0.25, value - 0.25));
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [playing, setPlaying, redo, undo, save, splitAtPlayhead, deleteSelection, seek, currentFrame, fps, t]);

  const handleRender = async () => {
    setRenderBusy(true);
    try {
      await save({ checkpoint: true });
      await queue({ data: { projectId, kind: "final_render" } });
      toast.success(t("toast.jobQueued"));
    } catch (error) {
      toast.error(error?.message || t("toast.jobFailed"));
    } finally {
      setRenderBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="grid h-screen place-items-center surface-0">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (notFound || !project || !timeline) {
    return (
      <div className="grid h-screen place-items-center surface-0 px-6 text-center">
        <div>
          <p className="text-[14px] font-medium">{t("project.detail.missing")}</p>
          <p className="mt-1 text-[12px] text-muted-foreground">{t("project.detail.missingBody")}</p>
          <Link to="/dashboard" className="mt-4 inline-block text-[12px] text-primary hover:underline">
            {t("common.back")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col surface-0 text-foreground">
      <EditorToolbar
        project={project}
        fps={fps}
        playing={playing}
        onTogglePlay={() => setPlaying(!playing)}
        saveState={saveState}
        onSave={() =>
          save({ checkpoint: true }).then(() => toast.success(t("toast.saved"))).catch(() => toast.error(t("toast.saveFailed")))
        }
        onUndo={undo}
        onRedo={redo}
        canUndo={canUndo}
        canRedo={canRedo}
        onSplit={splitAtPlayhead}
        onDelete={deleteSelection}
        hasSelection={!!selectedId}
        ripple={ripple}
        setRipple={setRipple}
        zoom={zoom}
        setZoom={setZoom}
        onAspect={(aspect) => operations.changeAspect(aspect)}
        onRender={handleRender}
        renderBusy={renderBusy}
        currentFrame={currentFrame}
        formatTimecode={formatTimecode}
      />

      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-[226px] shrink-0 border-r hairline bg-[hsl(var(--surface-1))] md:block">
          <MediaPanel
            projectId={project.id}
            media={media}
            timeline={timeline}
            currentFrame={currentFrame}
            onAdd={(asset) => {
              operations.addMedia(asset, undefined, currentFrame);
              toast.success(t("toast.mediaAddedToTimeline"));
            }}
            onAddText={(frame) => operations.addText({ atFrame: frame, text: "", presetId: "clean-title" })}
            onAddCaption={() =>
              operations.addText({ atFrame: currentFrame, text: "", role: "caption", presetId: "clean-title" })
            }
            onAddTrack={(kind) => {
              operations.addTrack(kind);
              toast.success(t(kind === "audio" ? "editor.addAudioTrack" : "editor.addVideoTrack"));
            }}
            onCutScenes={(asset) => {
              const items = (timeline.items ?? []).filter((item) => item.mediaId === asset.id);
              items.forEach((item) => operations.cutAtScenes(item.id, asset.scene_cuts ?? []));
              toast.success(t("toast.scenesCut"));
            }}
          />
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1 flex-col surface-0">
            <PreviewStage
              timeline={timeline}
              mediaUrls={mediaUrls}
              currentFrame={currentFrame}
              fps={fps}
              playing={playing}
            />
          </div>

          <div className="h-[286px] shrink-0">
            <Timeline
              timeline={timeline}
              fps={fps}
              currentFrame={currentFrame}
              onSeek={seek}
              selectedId={selectedId}
              onSelect={setSelectedId}
              operations={operations}
              mediaUrls={mediaUrls}
              zoom={zoom}
              ripple={ripple}
            />
          </div>

          <div className="flex h-6 shrink-0 items-center gap-3 border-t hairline bg-[hsl(var(--surface-1))] px-3 text-[10px] text-muted-foreground">
            <span className="mono-num">{formatTimecode(currentFrame, fps)}</span>
            <span className="mono-num">{fps} fps</span>
            <span className="mono-num">{formatTimecode(duration, fps)}</span>
            <span className="hidden sm:inline">{t("editor.engineNote")}</span>
            <span className="ml-auto hidden items-center gap-2 lg:flex">
              <span className={capabilities.webcodecs ? "text-emerald-400/80" : ""}>WebCodecs</span>
              <span className={capabilities.webgpu ? "text-emerald-400/80" : ""}>WebGPU</span>
              <span className={capabilities.workers ? "text-emerald-400/80" : ""}>Workers</span>
            </span>
          </div>
        </div>

        <aside className="hidden w-[300px] shrink-0 flex-col border-l hairline bg-[hsl(var(--surface-1))] lg:flex">
          <div className="flex h-8 shrink-0 items-center border-b hairline">
            {[
              ["inspector", t("editor.inspector")],
              ["captions", t("editor.captions")],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPanel(key)}
                className={cn(
                  "-mb-px flex-1 border-b-2 px-2 py-1.5 text-[11px] transition-colors",
                  panel === key
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="min-h-0 flex-1">
            {panel === "inspector" ? (
              <InspectorPanel timeline={timeline} fps={fps} selectedId={selectedId} operations={operations} />
            ) : (
              <CaptionsPanel
                timeline={timeline}
                fps={fps}
                operations={operations}
                currentFrame={currentFrame}
                selectedId={selectedId}
              />
            )}
          </div>
        </aside>
      </div>

      {project.unsupported?.length ? (
        <div className="flex items-start gap-2 border-t border-primary/20 bg-primary/[0.06] px-3 py-1.5 text-[10.5px] text-primary/90">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
          <span className="line-clamp-2">{project.unsupported.join(" · ")}</span>
        </div>
      ) : null}
    </div>
  );
}