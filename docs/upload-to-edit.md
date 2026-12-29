# Upload to edit: the customer creation flow

The customer uploads one clip and the editing preferences appear underneath it. There is no separate
preferences tab to discover: the whole configuration happens on the creation page, against the
project that the upload created.

## The journey

1. `/create` shows the name field and the upload area.
2. The first file creates the project (once, even when two files are chosen together) and the upload
   runs through the existing direct-to-storage path, with the existing source validation.
3. As soon as a source is registered, the preferences panel, the credit card and the start button
   appear. The project id is placed in the URL (`/create?project=…`), so a reload resumes the same
   video with its saved settings.
4. Every change is saved to the project through `saveEditSettings` (validated server-side, versioned).
5. "Create my video" freezes the settings into the job (`settings_snapshot`) and queues the existing
   `ai_edit` job. Nothing about the worker contract changed.
6. The same page switches to the processing view: the real phases the machine reports, the frozen
   configuration, and the review or project link when it finishes.

## Settings model

`src/lib/edit/settings.js` is the single source of truth:

- shape: `captions`, `video`, `audio`, `visual`, plus a `version` (currently 2);
- `defaultSettings(presetId)` derives from the existing presets, then neutralises anything unsupported;
- `normaliseSettings` validates every leaf, drops unknown keys and clamps ranges;
- `settingsBrief` writes the planner brief, and `engineSettings` returns only supported leaves;
- `settingsSnapshot` is the frozen copy stored on the job.

`src/lib/edit/settings-schema.js` is the zod mirror used by the server functions.

## Supported versus unavailable

| Capability | Options |
| --- | --- |
| applied | aspect ratio, 1080p output |
| AI-guided (written into the brief the planner follows) | captions on/off, smart cutting, pace, opening hook, silence and filler removal |
| coming soon (stored neutral, never sent, shown with a badge) | caption style, colour, size, position, word-by-word, highlights, emoji, callouts and cards, media cards, camera motion, opening zoom, transitions, titles, audio cleanup, voice enhancement, music, sound effects, 4K |

The mapping lives in `CAPABILITIES` and is enforced by tests: a leaf without a capability fails the
suite, and `engineSettings` proves planned leaves never reach the engine.

## Credits

`getEditQuote` reads the authoritative ledger and the platform settings, and reports the hold that
`queueRenderJob` will place, the balance, what is already reserved, and what remains. It reserves
nothing itself. No pricing, package or ledger behaviour was changed.

## Storage and validation

Uploads are unchanged: `UploadPrivateFile` for the small-file fallback and direct multipart upload to
the private bucket otherwise (both stored privately). Source rules (format, size, duration, minimum
short side, clip count) are the existing ones in `src/lib/clips/requirements.js`.

## Known limits

- The local worker does not read styling, audio or 4K options, which is why they are badged.
- Caption styling previews are illustrative until the engine applies a look.
- Nothing here was verified against a running Rust engine; the proposal, review link and processing
  stages are exercised through the labelled test worker only.
