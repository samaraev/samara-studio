# FreeCut integration — modifications record

Upstream: FreeCut main (https://github.com/walterlow/freecut), MIT licensed.
Archive inspected for this build: 3,126 entries, 2,964 TypeScript/React files under `src/`.
Full upstream licence text: `src/freecut/LICENSE`.

## What was vendored verbatim

| Upstream path | Vendored path | Notes |
| --- | --- | --- |
| `src/shared/timeline/defaults.ts` | `src/freecut/upstream/shared/timeline/defaults.ts` | `DEFAULT_FPS = 30`, `DEFAULT_TRACK_HEIGHT = 100` |
| `src/features/timeline/utils/audio-fade.ts` | `src/freecut/upstream/features/timeline/utils/audio-fade.ts` | fade handle geometry used by the clip UI |
| `src/features/timeline/utils/audio-volume.ts` | `src/freecut/upstream/features/timeline/utils/audio-volume.ts` | dB clamping and waveform scaling |

Only a header comment naming the upstream path and licence was added to each file.

## What was reproduced from upstream types (not copied as files)

The project data model is FreeCut's `Project` / `ProjectTimeline` schema from `src/types/`
(`project.ts`, `timeline.ts`, `transition.ts`, `text.ts`, `keyframe.ts`, `transform.ts`, `audio.ts`).
Samara stores the editor timeline in exactly that shape:

- tracks: `{ id, name, kind, height, locked, visible, muted, solo, volume, color, order }`
- items: `{ id, trackId, from, durationInFrames, label, type, mediaId, src, sourceStart, sourceEnd,
  sourceDuration, sourceFps, speed, transform, crop, volume, audioFadeIn, audioFadeOut, fadeIn,
  fadeOut, text, textRole, textStylePresetId, waveformData, thumbnailUrl }`
- transitions: `{ id, type, presentation, timing, leftClipId, rightClipId, trackId, durationInFrames, alignment }`
- captions: FreeCut text items with `type: 'text'` and `textRole: 'caption'` plus `captionSource`.

Fields FreeCut defines but this editor does not edit yet (keyframes, effects, masks, motion,
compositions, EQ, blend modes, text motion) are preserved untouched in the stored project and
reported as unsupported by the conversion layer instead of being dropped.

## What was NOT vendored, and why

The upstream React component tree (`src/features/editor`, `src/features/timeline`,
`src/runtime/*`, `src/infrastructure/gpu-*`) was not vendored into this build. It depends on
Tailwind v4 + `vite-plus`, Zustand stores, `mediabunny`, `@tanstack/react-virtual`, WebGPU/WebCodecs
renderers and ~2,900 interdependent modules. Those packages are not available in this runtime, so
mounting upstream's component tree here would not build. The editor in `src/components/editor`
is Samara's own UI over FreeCut's schema and timeline maths, and upstream's components remain the
target for the standalone Next.js migration (Stage 1 follow-up), where the upstream toolchain can
be installed unchanged.

## Storage replacement

Upstream's local-first layer (`src/infrastructure/storage/workspace-fs`, File System Access + OPFS)
is replaced by `src/lib/storage/media-storage.js`. Nothing in the editor reads a local filesystem
path; media is referenced by `mediaId` and resolved to a short-lived signed URL.
