// Server-side validation for editing preferences. The shape mirrors normaliseSettings exactly, so a
// hand-made request can never store a value the create flow itself would refuse.

import { z } from "zod";
import {
  ASPECTS,
  CAPTION_POSITIONS,
  CAPTION_STYLES,
  CUTTING,
  MOTION,
  MUSIC,
  PACING,
  RESOLUTIONS,
  TRANSITIONS,
  ZOOM,
} from "./settings.js";

const colour = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const editSettingsSchema = z.object({
  version: z.number().int().min(1).max(99).optional(),
  captions: z.object({
    enabled: z.boolean(),
    style: z.enum(CAPTION_STYLES),
    color: colour,
    size: z.number().int().min(60).max(140),
    position: z.enum(CAPTION_POSITIONS),
    dynamic: z.boolean(),
    highlight: z.boolean(),
    emoji: z.boolean(),
  }),
  video: z.object({
    cutting: z.enum(CUTTING),
    pacing: z.enum(PACING),
    hook: z.boolean(),
    removeSilences: z.boolean(),
    zoom: z.enum(ZOOM),
    motion: z.enum(MOTION),
    aspect: z.enum(ASPECTS),
    resolution: z.enum(RESOLUTIONS),
  }),
  audio: z.object({
    cleanup: z.boolean(),
    enhance: z.boolean(),
    music: z.enum(MUSIC),
    sfx: z.boolean(),
    musicVolume: z.number().int().min(0).max(100),
    voiceVolume: z.number().int().min(0).max(100),
  }),
  visual: z.object({
    transitions: z.enum(TRANSITIONS),
    mediaCards: z.boolean(),
    images: z.boolean(),
    callouts: z.boolean(),
    titles: z.boolean(),
    brandColor: colour,
  }),
});