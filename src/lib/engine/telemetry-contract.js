// Engine telemetry contract, version 1.
//
// The local engine reports what it actually did. This module is the single place that decides what
// a report means, so the route, the operator view and the tests all read the same rules.
//
// Two promises are enforced here and nowhere else:
//   1. A value is never promoted. A number the engine did not send is `unavailable`, not zero, and a
//      number the engine labelled `estimated` stays an estimate. Nothing is fabricated.
//   2. A report is identified by its job, its attempt and its content, so a replay can be recognised
//      instead of being counted twice.

export const CONTRACT_ID = "samara.engine.telemetry";
export const CONTRACT_VERSION = 1;
export const CONTRACT_NAME = `${CONTRACT_ID}/${CONTRACT_VERSION}`;
export const SUPPORTED_CONTRACT_VERSIONS = [1];

export const KINDS = {
  measured: "measured",
  estimated: "estimated",
  unavailable: "unavailable",
  notApplicable: "not_applicable",
};

const KIND_VALUES = Object.values(KINDS);

export const OUTCOMES = ["completed", "failed", "cancelled", "partial"];

export const ERROR_CATEGORIES = [
  "source_download",
  "source_invalid",
  "transcription",
  "vision",
  "editorial",
  "render",
  "upload",
  "resource_exhausted",
  "timeout",
  "engine_internal",
  "cancelled",
  "unknown",
];

// Fields the engine is expected to send for a finished job. Identity is required on every report;
// the rest may be `unavailable` or `not_applicable`, but it must be present and honest.
export const IDENTITY_FIELDS = ["job_id", "attempt_id", "engine_version", "outcome"];

// A cost derived from telemetry is only ever called measured when these are measured and the job
// completed. Kept identical to the cost model's own requirement.
export const COST_REQUIRED_FIELDS = [
  "source_duration_seconds",
  "analysis_seconds",
  "model_calls",
  "gpu_seconds",
  "render_seconds",
  "output_duration_seconds",
];

// Evidence a completed job must carry before its output can be called a delivered file. The stage
// order is enforced in output-evidence.js; this list is what the contract asks the engine for.
export const OUTPUT_EVIDENCE_FIELDS = [
  "render_completed",
  "upload_completed",
  "output_object_key",
  "output_size_bytes",
  "output_sha256",
  "probe_ok",
  "probe_video_streams",
  "probe_audio_streams",
  "probe_duration_seconds",
  "probe_size_bytes",
];

// The probe fields, listed separately because they answer a different question from the delivery
// fields above: delivery says a file was produced and uploaded, the probe says what is inside it.
export const OUTPUT_PROBE_FIELDS = [
  "probe_ok",
  "probe_container",
  "probe_video_streams",
  "probe_audio_streams",
  "probe_duration_seconds",
  "probe_width",
  "probe_height",
  "probe_fps",
  "probe_size_bytes",
  "audio_required",
];

// `paths` are the accepted spellings: the canonical flat key first, then the nested shapes a Rust
// or Python client naturally produces.
export const FIELD_SPECS = [
  { key: "job_id", group: "identity", type: "text", required: true, paths: ["job_id", "jobId"] },
  { key: "project_id", group: "identity", type: "text", paths: ["project_id", "projectId"] },
  { key: "attempt_id", group: "identity", type: "text", required: true, paths: ["attempt_id", "attemptId"] },
  { key: "engine_version", group: "identity", type: "text", required: true, paths: ["engine_version", "engineVersion", "engine.version"] },
  { key: "engine_id", group: "identity", type: "text", paths: ["engine_id", "engineId", "engine.id"] },
  { key: "started_at", group: "timing", type: "time", paths: ["started_at", "startedAt", "timing.started_at"] },
  { key: "completed_at", group: "timing", type: "time", paths: ["completed_at", "completedAt", "timing.completed_at"] },
  {
    key: "source_duration_seconds",
    group: "source",
    type: "number",
    paths: ["source_duration_seconds", "source.duration_seconds", "source.durationSeconds"],
  },
  { key: "source_width", group: "source", type: "number", paths: ["source_width", "source.width"] },
  { key: "source_height", group: "source", type: "number", paths: ["source_height", "source.height"] },
  { key: "source_fps", group: "source", type: "number", paths: ["source_fps", "source.fps"] },
  {
    key: "audio_duration_seconds",
    group: "source",
    type: "number",
    paths: ["audio_duration_seconds", "source.audio_duration_seconds", "audio.duration_seconds"],
  },
  { key: "speakers_detected", group: "content", type: "number", paths: ["speakers_detected", "content.speakers_detected"] },
  { key: "analysis_seconds", group: "workload", type: "number", paths: ["analysis_seconds", "timing.analysis_seconds"] },
  {
    key: "transcription_seconds",
    group: "workload",
    type: "number",
    paths: ["transcription_seconds", "timing.transcription_seconds"],
  },
  { key: "vision_seconds", group: "workload", type: "number", paths: ["vision_seconds", "timing.vision_seconds"] },
  { key: "editorial_seconds", group: "workload", type: "number", paths: ["editorial_seconds", "timing.editorial_seconds"] },
  { key: "render_seconds", group: "workload", type: "number", paths: ["render_seconds", "timing.render_seconds"] },
  { key: "gpu_seconds", group: "workload", type: "number", paths: ["gpu_seconds", "resources.gpu_seconds"] },
  { key: "cpu_seconds", group: "workload", type: "number", paths: ["cpu_seconds", "resources.cpu_seconds"] },
  { key: "model_calls", group: "workload", type: "number", paths: ["model_calls", "models.calls", "resources.model_calls"] },
  { key: "peak_vram_mb", group: "resources", type: "number", paths: ["peak_vram_mb", "resources.peak_vram_mb"] },
  { key: "peak_ram_mb", group: "resources", type: "number", paths: ["peak_ram_mb", "resources.peak_ram_mb"] },
  { key: "models", group: "models", type: "list", paths: ["models", "models.used"] },
  {
    key: "output_duration_seconds",
    group: "output",
    type: "number",
    paths: ["output_duration_seconds", "output.duration_seconds"],
  },
  { key: "output_width", group: "output", type: "number", paths: ["output_width", "output.width"] },
  { key: "output_height", group: "output", type: "number", paths: ["output_height", "output.height"] },
  { key: "output_fps", group: "output", type: "number", paths: ["output_fps", "output.fps"] },
  { key: "output_container", group: "output", type: "text", paths: ["output_container", "output.container"] },
  { key: "output_codec", group: "output", type: "text", paths: ["output_codec", "output.codec", "output.video_codec"] },
  // Delivery evidence. A duration alone is a claim about a render; these say a file exists, where it
  // is, how big it is and whether it is intact. Nothing here is inferred from the job's status.
  {
    key: "output_object_key",
    group: "delivery",
    type: "text",
    paths: ["output_object_key", "output.object_key", "output.key", "output.storage_key"],
  },
  { key: "output_size_bytes", group: "delivery", type: "number", paths: ["output_size_bytes", "output.size_bytes"] },
  { key: "output_sha256", group: "delivery", type: "text", paths: ["output_sha256", "output.sha256", "output.checksum"] },
  {
    key: "render_completed",
    group: "delivery",
    type: "boolean",
    paths: ["render_completed", "delivery.render_completed", "stages.render_completed"],
  },
  {
    key: "upload_completed",
    group: "delivery",
    type: "boolean",
    paths: ["upload_completed", "delivery.upload_completed", "stages.upload_completed"],
  },
  {
    key: "output_readable",
    group: "delivery",
    type: "boolean",
    paths: ["output_readable", "output.readable", "delivery.output_readable"],
  },
  // Post-render probe: the engine's own FFprobe inspection of the file it wrote. Storage can confirm
  // an object exists at a size; only the engine can say the container is readable and what streams it
  // holds. The control plane checks that the probe is present and agrees with the rest of the report;
  // it never decodes the file itself and never claims to.
  { key: "probe_ok", group: "probe", type: "boolean", paths: ["probe_ok", "probe.ok", "output.probe.ok"] },
  {
    key: "probe_container",
    group: "probe",
    type: "text",
    paths: ["probe_container", "probe.container", "output.probe.container"],
  },
  {
    key: "probe_video_streams",
    group: "probe",
    type: "number",
    paths: ["probe_video_streams", "probe.video_streams", "output.probe.video_streams"],
  },
  {
    key: "probe_audio_streams",
    group: "probe",
    type: "number",
    paths: ["probe_audio_streams", "probe.audio_streams", "output.probe.audio_streams"],
  },
  {
    key: "probe_duration_seconds",
    group: "probe",
    type: "number",
    paths: ["probe_duration_seconds", "probe.duration_seconds", "output.probe.duration_seconds"],
  },
  { key: "probe_width", group: "probe", type: "number", paths: ["probe_width", "probe.width", "output.probe.width"] },
  {
    key: "probe_height",
    group: "probe",
    type: "number",
    paths: ["probe_height", "probe.height", "output.probe.height"],
  },
  { key: "probe_fps", group: "probe", type: "number", paths: ["probe_fps", "probe.fps", "output.probe.fps"] },
  {
    key: "probe_size_bytes",
    group: "probe",
    type: "number",
    paths: ["probe_size_bytes", "probe.size_bytes", "output.probe.size_bytes"],
  },
  {
    key: "audio_required",
    group: "probe",
    type: "boolean",
    paths: ["audio_required", "output.audio_required", "probe.audio_required"],
  },
  { key: "outcome", group: "outcome", type: "enum", values: OUTCOMES, required: true, paths: ["outcome", "result.outcome"] },
  {
    key: "error_category",
    group: "outcome",
    type: "enum",
    values: ERROR_CATEGORIES,
    paths: ["error_category", "error.category", "result.error_category"],
  },
  { key: "error_message", group: "outcome", type: "text", max: 1000, paths: ["error_message", "error.message"] },
  {
    key: "attempt_number",
    group: "retry",
    type: "number",
    required: true,
    paths: ["attempt_number", "retry.attempt_number"],
  },
  { key: "max_attempts", group: "retry", type: "number", paths: ["max_attempts", "retry.max_attempts"] },
  {
    key: "previous_attempt_id",
    group: "retry",
    type: "text",
    paths: ["previous_attempt_id", "retry.previous_attempt_id"],
  },
];

const SPEC_BY_KEY = new Map(FIELD_SPECS.map((spec) => [spec.key, spec]));
const MODEL_KEYS = ["name", "version", "quantization", "role"];

export function fieldSpec(key) {
  return SPEC_BY_KEY.get(key) ?? null;
}

function pick(raw, path) {
  let current = raw;
  for (const segment of path.split(".")) {
    if (current === null || current === undefined || typeof current !== "object") return undefined;
    current = current[segment];
  }
  return current;
}

function firstPresent(raw, paths) {
  for (const path of paths) {
    const value = pick(raw, path);
    if (value !== undefined) return value;
  }
  return undefined;
}

// The engine may send a bare value or an explicit `{ value, kind }`. Only the engine may declare a
// value `estimated`; nothing here ever upgrades a kind.
function declared(value) {
  if (value && typeof value === "object" && !Array.isArray(value) && "kind" in value) {
    const kind = KIND_VALUES.includes(value.kind) ? value.kind : KINDS.unavailable;
    return { declared: true, kind, value: value.value };
  }
  return { declared: false, kind: null, value };
}

function normalizeNumber(value, kind) {
  if (kind === KINDS.unavailable || kind === KINDS.notApplicable) return { value: null, kind };
  if (value === null || value === undefined || value === "") return { value: null, kind: KINDS.unavailable };
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return { value: null, kind: KINDS.unavailable, note: "invalid_number" };
  return { value: parsed, kind };
}

function normalizeText(value, spec, kind) {
  if (kind === KINDS.unavailable || kind === KINDS.notApplicable) return { value: null, kind };
  if (value === null || value === undefined) return { value: null, kind: KINDS.unavailable };
  if (typeof value !== "string") return { value: null, kind: KINDS.unavailable, note: "invalid_text" };
  const trimmed = value.trim();
  if (!trimmed) return { value: null, kind: KINDS.unavailable };
  return { value: trimmed.slice(0, spec.max ?? 200), kind };
}

function normalizeTime(value, kind) {
  if (kind === KINDS.unavailable || kind === KINDS.notApplicable) return { value: null, kind };
  if (typeof value !== "string" && typeof value !== "number") return { value: null, kind: KINDS.unavailable };
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { value: null, kind: KINDS.unavailable, note: "invalid_time" };
  return { value: date.toISOString(), kind };
}

function normalizeBoolean(value, kind) {
  if (kind === KINDS.unavailable || kind === KINDS.notApplicable) return { value: null, kind };
  if (value === true || value === "true") return { value: true, kind };
  if (value === false || value === "false") return { value: false, kind };
  if (value === null || value === undefined) return { value: null, kind: KINDS.unavailable };
  return { value: null, kind: KINDS.unavailable, note: "invalid_boolean" };
}

function normalizeModels(value, kind) {
  if (kind === KINDS.notApplicable) return { value: [], kind };
  if (!Array.isArray(value)) return { value: [], kind: KINDS.unavailable };
  const models = value
    .filter((entry) => entry && typeof entry === "object")
    .slice(0, 12)
    .map((entry) => {
      const model = {};
      for (const key of MODEL_KEYS) {
        if (typeof entry[key] === "string" && entry[key].trim()) model[key] = entry[key].trim().slice(0, 120);
      }
      return Object.keys(model).length ? model : null;
    })
    .filter(Boolean);
  if (!models.length) return { value: [], kind: KINDS.unavailable };
  return { value: models, kind: kind ?? KINDS.measured };
}

function normalizeField(raw, spec) {
  const found = declared(firstPresent(raw, spec.paths));
  const value = found.value;
  const kind = found.kind;

  // A declared kind wins even without a value: `not_applicable` is information, not an omission.
  if (kind === KINDS.unavailable || kind === KINDS.notApplicable) {
    return { value: spec.type === "list" ? [] : null, kind };
  }
  if (value === undefined) {
    return { value: spec.type === "list" ? [] : null, kind: KINDS.unavailable, absent: true };
  }

  if (spec.type === "number") return normalizeNumber(value, kind ?? KINDS.measured);
  if (spec.type === "boolean") return normalizeBoolean(value, kind ?? KINDS.measured);
  if (spec.type === "time") return normalizeTime(value, kind ?? KINDS.measured);
  if (spec.type === "list") return normalizeModels(value, kind);
  if (spec.type === "enum") {
    const text = typeof value === "string" ? value.trim().toLowerCase() : "";
    if (!spec.values.includes(text)) {
      return { value: null, kind: KINDS.unavailable, note: "invalid_enum" };
    }
    return { value: text, kind: kind ?? KINDS.measured };
  }
  return normalizeText(value, spec, kind ?? KINDS.measured);
}

export function parseContractVersion(value) {
  if (value === undefined || value === null || value === "") {
    return { ok: true, version: CONTRACT_VERSION, declared: false };
  }
  const text = String(value).trim();
  const match = text.match(/(\d+)\s*$/);
  if (!match) return { ok: false, version: null, declared: true, received: text.slice(0, 60) };
  const version = Number(match[1]);
  return {
    ok: SUPPORTED_CONTRACT_VERSIONS.includes(version),
    version,
    declared: true,
    received: text.slice(0, 60),
  };
}

export function telemetryCompleteness(fields) {
  const entries = Object.entries(fields);
  const counts = { measured: 0, estimated: 0, unavailable: 0, not_applicable: 0 };
  const measuredKeys = [];
  const unavailableKeys = [];

  for (const [key, field] of entries) {
    if (counts[field.kind] !== undefined) counts[field.kind] += 1;
    if (field.kind === KINDS.measured) measuredKeys.push(key);
    if (field.kind === KINDS.unavailable) unavailableKeys.push(key);
  }

  const requiredMissing = IDENTITY_FIELDS.filter((key) => fields[key]?.kind !== KINDS.measured);
  const costMissing = COST_REQUIRED_FIELDS.filter((key) => fields[key]?.kind !== KINDS.measured);
  const total = entries.length || 1;

  return {
    fields: entries.length,
    ...counts,
    ratio: Math.round((counts.measured / total) * 100) / 100,
    requiredMissing,
    costMissing,
    costComplete: costMissing.length === 0 && fields.outcome?.value === "completed",
    label:
      counts.measured === 0
        ? "absent"
        : requiredMissing.length || costMissing.length
          ? "partial"
          : "complete",
  };
}

export function normalizeReport(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const contract = parseContractVersion(source.contract ?? source.contract_version);
  const errors = [];
  const warnings = [];

  if (!contract.ok) {
    errors.push({ code: "unsupported_contract_version", received: contract.received ?? null });
  }

  const fields = {};
  for (const spec of FIELD_SPECS) {
    const field = normalizeField(source, spec);
    fields[spec.key] = field;
    if (spec.required && field.kind !== KINDS.measured) {
      warnings.push({ code: "required_field_missing", field: spec.key });
    }
    if (field.note) warnings.push({ code: field.note, field: spec.key });
  }

  const values = {};
  const kinds = {};
  for (const [key, field] of Object.entries(fields)) {
    kinds[key] = field.kind;
    if (field.kind === KINDS.measured && typeof field.value === "number") values[key] = field.value;
  }

  const report = {
    contract: CONTRACT_NAME,
    contract_version: contract.version ?? null,
    job_id: fields.job_id.value,
    project_id: fields.project_id.value,
    attempt_id: fields.attempt_id.value,
    engine_version: fields.engine_version.value,
    engine_id: fields.engine_id.value,
    started_at: fields.started_at.value,
    completed_at: fields.completed_at.value,
    outcome: fields.outcome.value,
    error_category: fields.error_category.value,
    error_message: fields.error_message.value,
    models: fields.models.value,
    fields,
    values,
    kinds,
    attempt_number: fields.attempt_number.value,
    max_attempts: fields.max_attempts.value,
    previous_attempt_id: fields.previous_attempt_id.value,
  };

  report.completeness = telemetryCompleteness(fields);
  report.fingerprint = reportFingerprint(report);
  report.ok = errors.length === 0 && Boolean(report.job_id) && Boolean(report.attempt_id);

  if (!report.job_id) errors.push({ code: "job_id_required" });
  if (!report.attempt_id) errors.push({ code: "attempt_id_required" });

  return { ok: report.ok, errors, warnings, report, contract };
}

// What the cost model is allowed to read: measured numbers only, plus a completion flag that is
// true only when the engine itself reported `completed`.
export function usageForCosting(report) {
  const values = report?.values ?? {};
  const usage = {};
  for (const key of [
    "source_duration_seconds",
    "analysis_seconds",
    "transcription_seconds",
    "vision_seconds",
    "editorial_seconds",
    "gpu_seconds",
    "render_seconds",
    "model_calls",
    "output_duration_seconds",
  ]) {
    if (typeof values[key] === "number") usage[key] = values[key];
  }
  usage.completed = report?.outcome === "completed";
  return usage;
}

// Stable identity of a report's content. A replayed report produces the same fingerprint; a genuine
// second attempt does not, because its timings, attempt id and outcome differ.
export function reportFingerprint(report) {
  const parts = [];
  for (const key of Object.keys(report?.fields ?? {}).sort()) {
    const field = report.fields[key];
    const value = Array.isArray(field.value) ? JSON.stringify(field.value) : String(field.value ?? "");
    parts.push(`${key}:${field.kind}:${value}`);
  }
  const text = parts.join("|");
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(index)) >>> 0;
  }
  return `fp_${hash.toString(16).padStart(8, "0")}`;
}

// The shape documented for the engine. Derived from FIELD_SPECS so the document cannot drift from
// the code that validates it.
export function contractDescriptor() {
  return {
    contract: CONTRACT_NAME,
    version: CONTRACT_VERSION,
    supported_versions: SUPPORTED_CONTRACT_VERSIONS,
    outcomes: OUTCOMES,
    error_categories: ERROR_CATEGORIES,
    kinds: KIND_VALUES,
    fields: FIELD_SPECS.map((spec) => ({
      key: spec.key,
      group: spec.group,
      type: spec.type,
      required: Boolean(spec.required),
      ...(spec.values ? { values: spec.values } : {}),
      accepted_paths: spec.paths,
    })),
    identity_fields: IDENTITY_FIELDS,
    cost_required_fields: COST_REQUIRED_FIELDS,
    output_evidence_fields: OUTPUT_EVIDENCE_FIELDS,
    output_probe_fields: OUTPUT_PROBE_FIELDS,
    output_stages: ["render_completed", "upload_completed", "output_verified", "customer_delivered"],
  };
}