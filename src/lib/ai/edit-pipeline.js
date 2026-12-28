// The cloud AI edit: transcribe the project's real uploaded audio, ask a model for an edit
// plan grounded in that transcript and in the real durations, then validate it.
//
// What this does NOT do: it does not watch the picture, it does not align words to frames
// and it does not render. Scene cuts detected in the browser and silence ranges are passed
// in as hints; word-level caption alignment needs the worker's timestamped Whisper.

import { heuristicSegments, validatePlan } from "./edl-from-plan";

const MAX_SOURCES = 4;
const MAX_TRANSCRIPT_CHARS = 8000;
const MIN_TRANSCRIPT_CHARS = 20;

const PLAN_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", description: "A short title for the cut, in the project language." },
    summary: { type: "string", description: "One sentence describing the edit." },
    segments: {
      type: "array",
      items: {
        type: "object",
        properties: {
          mediaId: { type: "string" },
          sourceIn: { type: "number" },
          sourceOut: { type: "number" },
          caption: { type: "string" },
        },
        required: ["mediaId", "sourceIn", "sourceOut"],
      },
    },
  },
  required: ["segments"],
};

const round = (value) => Number((Number(value) || 0).toFixed(2));

function buildPrompt({ project, sources, transcripts, brief, language }) {
  const inventory = sources.map((asset) => ({
    mediaId: asset.id,
    name: asset.name,
    kind: asset.kind,
    durationSeconds: round(asset.duration_seconds),
    detectedSilences: (asset.silences ?? []).slice(0, 20).map((range) => [round(range.start), round(range.end)]),
    detectedSceneCuts: (asset.scene_cuts ?? []).slice(0, 30).map(round),
  }));

  const speech = transcripts
    .map((entry) => `SOURCE ${entry.mediaId} (${entry.name}):\n${entry.text}`)
    .join("\n\n");

  return `You are a professional video editor planning a first cut for a customer.

PROJECT
- Name: ${project.name}
- Target aspect ratio: ${project.aspect_ratio}
- Output language for titles and captions: ${language === "ru" ? "Russian" : "English"}
- Customer brief: ${brief || "(none given, make a clear, well paced cut)"}

SOURCE MEDIA (the only footage that exists)
${JSON.stringify(inventory, null, 2)}

SPEECH TRANSCRIPTS (plain text, no word timings)
${speech}

TASK
Choose an ordered list of segments that make a coherent cut from this footage.

RULES
- mediaId must be one of the mediaId values above. Never invent a source.
- sourceIn and sourceOut are seconds inside that source: 0 <= sourceIn < sourceOut <= durationSeconds.
- Between 6 and 16 segments. Each segment 2 to 8 seconds. Total 20 to 60 seconds.
- Keep a logical narrative order. Do not reuse the same span twice.
- Avoid spans the inventory marks as detected silences unless the brief asks for quiet moments.
- Prefer starting and ending segments on the detected scene cuts when they exist.
- caption: one short line (max 90 characters) of what is said or what happens, in the output language. The transcript has no timings, so distribute its lines in order across the segments; keep each caption close to the words of that source.
- title: max 6 words.

Return only the JSON described by the schema.`;
}

export async function buildEditPlan({ base44, project, media, brief = "", language = "en" }) {
  const service = base44.asServiceRole ?? base44;
  const sources = (media ?? [])
    .filter((asset) => asset.kind === "video" || asset.kind === "audio")
    .filter((asset) => (Number(asset.duration_seconds) || 0) > 1)
    .slice(0, MAX_SOURCES);

  const transcripts = [];
  for (const asset of sources) {
    try {
      const { signed_url } = await service.integrations.Core.CreateFileSignedUrl({
        file_uri: asset.file_uri,
        expires_in: 1800,
      });
      const text = await service.integrations.Core.TranscribeAudio({ audio_url: signed_url });
      const clean = String(text ?? "").trim();
      if (clean.length >= MIN_TRANSCRIPT_CHARS) {
        transcripts.push({ mediaId: asset.id, name: asset.name, text: clean.slice(0, MAX_TRANSCRIPT_CHARS) });
      }
    } catch {
      // A source without an audio track cannot be transcribed. It still stays usable for a
      // heuristic cut, so this is not a failure of the edit.
    }
  }

  if (!transcripts.length) {
    return {
      plan: {
        title: project.name,
        summary: "No speech detected in the sources; the cut is paced from their durations and detected scenes.",
        segments: heuristicSegments(sources),
        source: "heuristic",
        transcriptChars: 0,
      },
      planSource: "heuristic",
      transcriptSources: 0,
      sources: sources.length,
    };
  }

  const response = await service.integrations.Core.InvokeLLM({
    prompt: buildPrompt({ project, sources, transcripts, brief, language }),
    response_json_schema: PLAN_SCHEMA,
  });

  const plan = typeof response === "string" ? JSON.parse(response) : response;
  const segments = validatePlan(plan, sources);
  const transcriptChars = transcripts.reduce((total, entry) => total + entry.text.length, 0);

  if (!segments.length) {
    return {
      plan: {
        title: project.name,
        summary: "The planner returned no usable segments; a heuristic cut was used instead.",
        segments: heuristicSegments(sources),
        source: "heuristic",
        transcriptChars,
      },
      planSource: "heuristic",
      transcriptSources: transcripts.length,
      sources: sources.length,
    };
  }

  return {
    plan: { ...plan, segments, source: "transcript", transcriptChars },
    planSource: "transcript",
    transcriptSources: transcripts.length,
    sources: sources.length,
  };
}