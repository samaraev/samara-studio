# FreeCut UI integration audit

Scope: can FreeCut's actual React editor components be mounted inside this Samara Studio app,
incrementally, without a destructive dependency replacement?

Conclusion: **not in this runtime.** The headless logic is integrable and already integrated;
the component tree needs a second build pipeline and a different storage architecture. The
recommended sustainable path is an isolated, prebuilt editor bundle (option C below).

## 1. What upstream actually requires

Evidence from the FreeCut archive (`freecut-main`, 3,126 entries; 1,975 `.ts` + 608 `.tsx` under `src/`):

| Requirement | Upstream | This app | Conflict |
| --- | --- | --- | --- |
| Styling | Tailwind CSS **v4**, CSS-first `@theme`, no config file | Tailwind **v3.4.17** with `tailwind.config.js` and HSL tokens in `src/index.css` | Hard: v4 changes preflight and the token mechanism; installing it rewrites every screen |
| Build | `vite-plus` (Rolldown-based CLI), its own plugin set | `vite.config.js` is fixed by the platform: `@base44/vite-plugin`, `cloudflare`, `tanstackStart`, `react` | Hard: the platform pins this plugin chain and the Worker build |
| Media runtime | `mediabunny` (WebCodecs demux/mux) | not installed | Soft: installable, but it pulls the whole export path with it |
| Timeline UI | `react-virtual`, `zustand` | not installed | Soft: installable |
| Types | TypeScript sources | plain JS/JSX app, no `typescript` package | Not blocking: Vite transpiles TS/TSX syntax; the cost is losing type-checking, not compilation |
| Persistence | `src/infrastructure/storage/workspace-fs`: File System Access API + OPFS, projects are files in a user-chosen folder | cloud entities (`Project`, `ProjectVersion`) + signed URLs | Hard: the editor's stores hydrate from directory handles behind a user gesture; a cloud adapter means rewriting that layer, not swapping one module |
| Playback | `src/runtime`: custom clock + WebGPU compositor, WGSL shaders | `<video>` preview driven by the timeline | Hard: WebGPU compositor is the editor's render core; without it the mounted UI cannot draw a frame |
| Local AI | Parakeet / Whisper / Kokoro / MusicGen on device | disabled by design (worker owns AI) | Design conflict, resolvable |
| i18n | 9 locales, no Russian | EN/RU central dictionary | Soft |

The component tree is not a library: it is an application. Its imports assume the upstream
aliases, its stores assume the upstream storage, and its preview assumes the upstream runtime.

## 2. Options considered

**A. Headless logic vendoring (current).**
Vendor the parts that are pure: `ProjectTimeline`/`Project`/`Transition` types as the storage
schema, `shared/timeline/defaults.ts`, `features/timeline/utils/audio-fade.ts` and
`audio-volume.ts`, text preset ids, the caption convention. Zero build risk, no fork, and the
data stays convertible. Already done, and it is what makes the timeline interoperable.

**B. Mount upstream in an isolated module inside this app.**
Would need a second Tailwind v4 build, a second Vite pipeline, and the storage/playback rewrite.
The platform owns `vite.config.js` and the Worker build, so this cannot be done here without
breaking the app. Rejected.

**C. Integrate a prebuilt upstream bundle (recommended).**
Ask the FreeCut author for, or produce once in a separate repo, a build of the editor as an ESM
bundle plus CSS, exposing a small message API:
`mount(el, { project, mediaResolver })`, `on('change', timeline)`, `on('save')`.
Samara then renders it as an isolated component (iframe or dynamic import) behind the same
`/editor/:projectId` route, passes signed media URLs in, and receives `ProjectTimeline` back.
Our conversion layer already speaks that format, so the swap is contained to one component and
the existing editor stays as the fallback. This is the only path that gives real upstream UI
without forking 2,900 files or changing the platform's build.

**D. Fork upstream to Tailwind v3 + cloud storage.**
Viable long term with the author's cooperation, out of scope now: it is a maintained fork of the
whole application.

## 3. What was done in this pass instead

- Kept option A and extended the surrounding functionality that upstream would have provided:
  real AI cut planning from a transcript, browser scene/silence analysis, scene cutting, worker
  leases and retries.
- Recorded the blocker list above so option C can be executed without another audit.

## 4. Re-audit triggers

Revisit this document if any of the following changes: the platform allows a custom Vite/Tailwind
setup, upstream ships a framework-agnostic editor package, or Samara moves to independent hosting
where Tailwind v4 and `vite-plus` are available.
