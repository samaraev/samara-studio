import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  getProjectWorkspace,
  saveTimeline as saveTimelineFn,
  updateProject as updateProjectFn,
} from "@/lib/server-fns";
import { freecutToSamara } from "@/lib/edl/freecut";
import { ASPECT_PRESETS, canvasFor } from "@/lib/edl/samara";
import { resolveMediaUrl } from "@/lib/storage/media-storage";
import { releaseFilmstrips } from "@/lib/media/filmstrip";
import {
  addClipFromMedia,
  addTextItem,
  cutAtScenes,
  duplicateItem,
  parseSrt,
  rippleDelete,
  setTransition,
  splitItem,
  timelineDuration,
  toggleTrack,
  addTrack as addTrackOp,
  transitionFor,
  trimItem,
  moveItem,
  updateItem,
  syncCaptionsToEdl,
} from "@/lib/editor/model";

const MAX_HISTORY = 60;
const CHECKPOINT_INTERVAL_MS = 3 * 60 * 1000;

function normalizeTimeline(raw, project) {
  const timeline = raw && typeof raw === "object" ? raw : {};
  const fps = project?.fps || 30;
  const canvas = timeline.samara?.canvas ?? {
    width: project?.width || ASPECT_PRESETS[project?.aspect_ratio ?? "16:9"].width,
    height: project?.height || ASPECT_PRESETS[project?.aspect_ratio ?? "16:9"].height,
    fps,
    backgroundColor: "#000000",
  };
  return {
    tracks: Array.isArray(timeline.tracks) ? timeline.tracks : [],
    items: Array.isArray(timeline.items) ? timeline.items : [],
    transitions: Array.isArray(timeline.transitions) ? timeline.transitions : [],
    markers: Array.isArray(timeline.markers) ? timeline.markers : [],
    currentFrame: timeline.currentFrame ?? 0,
    zoomLevel: timeline.zoomLevel ?? 1,
    masterBusDb: timeline.masterBusDb ?? 0,
    ...timeline,
    samara: {
      ...(timeline.samara ?? {}),
      fps,
      canvas,
      aspectRatio: timeline.samara?.aspectRatio ?? project?.aspect_ratio ?? "16:9",
      meta: { ...(timeline.samara?.meta ?? {}), mode: project?.mode ?? "manual" },
    },
  };
}

export function useProjectEditor(projectId) {
  const loadWorkspace = useServerFn(getProjectWorkspace);
  const persist = useServerFn(saveTimelineFn);
  const persistProject = useServerFn(updateProjectFn);

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [project, setProject] = useState(null);
  const [media, setMedia] = useState([]);
  const [mediaUrls, setMediaUrls] = useState({});
  const [previewUrl, setPreviewUrl] = useState(null);
  const [timeline, setTimeline] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [currentFrame, setCurrentFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [saveState, setSaveState] = useState("saved");
  const [dirty, setDirty] = useState(false);
  const [historyVersion, setHistoryVersion] = useState(0);

  const history = useRef({ past: [], future: [] });
  const urlCache = useRef(new Map());
  const lastCheckpoint = useRef(Date.now());

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    loadWorkspace({ data: { projectId } })
      .then(async (workspace) => {
        if (cancelled) return;
        if (!workspace?.project) {
          setNotFound(true);
          setLoading(false);
          return;
        }
        const nextTimeline = normalizeTimeline(workspace.project.freecut_project, workspace.project);
        setProject(workspace.project);
        setMedia(workspace.media ?? []);
        setTimeline(nextTimeline);
        setCurrentFrame(nextTimeline.currentFrame ?? 0);
        setLoading(false);

        const urls = {};
        await Promise.all(
          (workspace.media ?? []).map(async (asset) => {
            try {
              urls[asset.id] = await resolveMediaUrl(asset.file_uri, urlCache.current, projectId);
            } catch {
              urls[asset.id] = null;
            }
          }),
        );
        if (!cancelled) setMediaUrls(urls);
        if (workspace.project.preview_uri && !cancelled) {
          try {
            setPreviewUrl(await resolveMediaUrl(workspace.project.preview_uri, urlCache.current, projectId));
          } catch {
            setPreviewUrl(null);
          }
        }
      })
      .catch((error) => {
        if (cancelled) return;
        setLoading(false);
        if (error?.status === 404) setNotFound(true);
        else throw error;
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, loadWorkspace]);

  useEffect(() => () => releaseFilmstrips(), []);

  const duration = useMemo(() => (timeline ? timelineDuration(timeline) : 0), [timeline]);
  const fps = timeline?.samara?.fps || project?.fps || 30;

  const commit = useCallback((mutator) => {
    setTimeline((previous) => {
      if (!previous) return previous;
      const next = mutator(previous);
      if (!next || next === previous) return previous;
      history.current.past = [...history.current.past.slice(-(MAX_HISTORY - 1)), previous];
      history.current.future = [];
      return next;
    });
    setHistoryVersion((value) => value + 1);
    setDirty(true);
  }, []);

  const undo = useCallback(() => {
    setTimeline((previous) => {
      const past = history.current.past;
      if (!past.length) return previous;
      const restored = past[past.length - 1];
      history.current.past = past.slice(0, -1);
      history.current.future = [previous, ...history.current.future].slice(0, MAX_HISTORY);
      return restored;
    });
    setHistoryVersion((value) => value + 1);
    setDirty(true);
  }, []);

  const redo = useCallback(() => {
    setTimeline((previous) => {
      const future = history.current.future;
      if (!future.length) return previous;
      const restored = future[0];
      history.current.future = future.slice(1);
      history.current.past = [...history.current.past, previous].slice(-MAX_HISTORY);
      return restored;
    });
    setHistoryVersion((value) => value + 1);
    setDirty(true);
  }, []);

  const buildEdl = useCallback(
    (nextTimeline) =>
      freecutToSamara(
        {
          name: project?.name,
          metadata: {
            width: nextTimeline.samara.canvas.width,
            height: nextTimeline.samara.canvas.height,
            fps: nextTimeline.samara.fps,
            backgroundColor: nextTimeline.samara.canvas.backgroundColor,
          },
        },
        syncCaptionsToEdl(nextTimeline),
      ).edl,
    [project?.name],
  );

  const save = useCallback(
    async ({ checkpoint = false, label } = {}) => {
      if (!timeline || !project) return null;
      setSaveState("saving");
      try {
        const edl = buildEdl(timeline);
        const result = await persist({
          data: { projectId: project.id, timeline, edl, createCheckpoint: checkpoint, label },
        });
        setSaveState("saved");
        setDirty(false);
        setProject((previous) =>
          previous
            ? {
                ...previous,
                last_saved_at: result.savedAt,
                duration_frames: result.durationFrames,
                duration_seconds: result.durationFrames / fps,
                unsupported: edl.unsupported ?? [],
              }
            : previous,
        );
        if (checkpoint) lastCheckpoint.current = Date.now();
        return result;
      } catch (error) {
        setSaveState("error");
        throw error;
      }
    },
    [timeline, project, persist, buildEdl, fps],
  );

  // Autosave: debounce edits, then checkpoint occasionally so history stays recoverable.
  useEffect(() => {
    if (!dirty || !timeline || !project) return undefined;
    const timer = setTimeout(() => {
      const checkpoint = Date.now() - lastCheckpoint.current > CHECKPOINT_INTERVAL_MS;
      save({ checkpoint }).catch(() => {});
    }, 1400);
    return () => clearTimeout(timer);
  }, [dirty, timeline, project, save]);

  const operations = useMemo(
    () => ({
      select: setSelectedId,
      updateItem: (itemId, patch) => commit((tl) => updateItem(tl, itemId, patch)),
      move: (itemId, target, opts) => commit((tl) => moveItem(tl, itemId, target, opts)),
      trim: (itemId, edge, delta) => commit((tl) => trimItem(tl, itemId, edge, delta)),
      split: (itemId, frame) => {
        let createdId = null;
        commit((tl) => {
          const result = splitItem(tl, itemId, frame);
          createdId = result.rightId;
          return result.timeline;
        });
        return createdId;
      },
      rippleDelete: (itemId) => {
        commit((tl) => rippleDelete(tl, itemId));
        setSelectedId(null);
      },
      duplicate: (itemId) => {
        let createdId = null;
        commit((tl) => {
          const result = duplicateItem(tl, itemId);
          createdId = result.newId;
          return result.timeline;
        });
        if (createdId) setSelectedId(createdId);
      },
      toggleTrack: (trackId, field) => commit((tl) => toggleTrack(tl, trackId, field)),
      addTrack: (kind) => commit((tl) => addTrackOp(tl, kind)),
      addTransition: (itemId, frames) => commit((tl) => setTransition(tl, itemId, frames)),
      cutAtScenes: (itemId, scenes) => commit((tl) => cutAtScenes(tl, itemId, scenes, fps)),
      transitionFor: (itemId) => (timeline ? transitionFor(timeline, itemId) : null),
      addMedia: (asset, trackId, atFrame) =>
        commit((tl) =>
          addClipFromMedia(tl, { media: { ...asset, waveform: asset.waveform }, trackId, atFrame, fps }),
        ),
      addText: (options) => {
        let createdId = null;
        commit((tl) => {
          const next = addTextItem(tl, { ...options, fps });
          const added = (next.items ?? []).find((item) => !(tl.items ?? []).some((old) => old.id === item.id));
          createdId = added?.id ?? null;
          return next;
        });
        if (createdId) setSelectedId(createdId);
        return createdId;
      },
      importSrt: (text) => {
        const trackId =
          timeline?.tracks?.find((track) => track.samaraKind === "text")?.id ?? timeline?.tracks?.[0]?.id;
        const parsed = parseSrt(text, fps, trackId);
        if (!parsed) return 0;
        commit((tl) => ({
          ...tl,
          items: [...(tl.items ?? []), ...parsed.map((item) => ({ ...item, trackId: item.trackId ?? trackId }))],
        }));
        return parsed.length;
      },
      changeAspect: async (ratio) => {
        const canvas = canvasFor(ratio, fps);
        commit((tl) => ({ ...tl, samara: { ...tl.samara, aspectRatio: ratio, canvas } }));
        await persistProject({
          data: {
            projectId,
            patch: { aspect_ratio: ratio, width: canvas.width, height: canvas.height },
          },
        });
        setProject((previous) =>
          previous ? { ...previous, aspect_ratio: ratio, width: canvas.width, height: canvas.height } : previous,
        );
      },
    }),
    [commit, timeline, fps, persistProject, projectId],
  );

  const seek = useCallback(
    (frame) => {
      setCurrentFrame(Math.max(0, Math.min(duration || 0, Math.round(frame))));
    },
    [duration],
  );

  return {
    loading,
    notFound,
    project,
    media,
    mediaUrls,
    previewUrl,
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
    dirty,
    save,
    undo,
    redo,
    canUndo: history.current.past.length > 0,
    canRedo: history.current.future.length > 0,
    historyVersion,
    operations,
  };
}