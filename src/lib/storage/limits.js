// Product limits for the file storage plane. Pure functions so they can be tested and used
// by both the browser (to display limits) and the server (to enforce them).

export const GIB = 1024 * 1024 * 1024;
export const MIB = 1024 * 1024;

export const DEFAULT_LIMITS = {
  max_file_bytes: 20 * GIB,
  max_project_bytes: 100 * GIB,
  max_files_per_project: 50,
  max_output_bytes: 20 * GIB,
  max_customer_bytes: 500 * GIB,
  signed_url_seconds: 3600,
  part_size_bytes: 64 * MIB,
  retention_days: 30,
  allowed_formats: [
    "video/mp4",
    "video/quicktime",
    "video/x-matroska",
    "video/webm",
    "video/x-msvideo",
    "audio/mpeg",
    "audio/wav",
    "audio/x-wav",
    "audio/mp4",
    "audio/aac",
    "audio/flac",
    "audio/ogg",
  ],
};

export const EXTENSIONS = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/x-matroska": "mkv",
  "video/webm": "webm",
  "video/x-msvideo": "avi",
  "audio/mpeg": "mp3",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/mp4": "m4a",
  "audio/aac": "aac",
  "audio/flac": "flac",
  "audio/ogg": "ogg",
};

export function mergeLimits(stored) {
  const source = stored && typeof stored === "object" ? stored : {};
  const merged = { ...DEFAULT_LIMITS };
  for (const key of Object.keys(DEFAULT_LIMITS)) {
    if (Array.isArray(DEFAULT_LIMITS[key])) {
      if (Array.isArray(source[key]) && source[key].length) merged[key] = source[key].map(String);
    } else if (Number.isFinite(Number(source[key])) && Number(source[key]) > 0) {
      merged[key] = Number(source[key]);
    }
  }
  return merged;
}

export function formatBytes(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)));
  const size = value / 1024 ** index;
  const shown = index === 0 || size >= 10 ? Math.round(size) : Number(size.toFixed(1));
  return `${shown} ${units[index]}`;
}

export function extensionFor(mime, name = "") {
  if (EXTENSIONS[mime]) return EXTENSIONS[mime];
  const fromName = String(name).split(".").pop();
  return /^[a-z0-9]{1,5}$/i.test(fromName || "") ? fromName.toLowerCase() : "bin";
}

// What the browser may send, checked again on the server when the session is created.
export function validateUpload({ mime, size, name }, limits, usage = { files: 0, bytes: 0 }) {
  const allowed = limits.allowed_formats ?? DEFAULT_LIMITS.allowed_formats;
  if (!allowed.includes(mime)) {
    return { ok: false, error: "format_not_allowed", message: `Unsupported format: ${mime || "unknown"}.` };
  }
  if (!(size > 0)) {
    return { ok: false, error: "empty_file", message: "The file is empty." };
  }
  if (size > limits.max_file_bytes) {
    return {
      ok: false,
      error: "file_too_large",
      message: `That file is larger than the ${formatBytes(limits.max_file_bytes)} limit.`,
    };
  }
  if (usage.files + 1 > limits.max_files_per_project) {
    return {
      ok: false,
      error: "too_many_files",
      message: `A project can hold at most ${limits.max_files_per_project} files.`,
    };
  }
  if (usage.bytes + size > limits.max_project_bytes) {
    return {
      ok: false,
      error: "project_too_large",
      message: `This project would exceed its ${formatBytes(limits.max_project_bytes)} storage budget.`,
    };
  }
  return { ok: true };
}

// Safe, collision-free object key. Never derived from the browser's string alone.
export function buildObjectKey({ projectId, name, random, prefix = "projects" }) {
  const safeProject = String(projectId || "unassigned").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64) || "unassigned";
  const base =
    String(name || "file")
      .replace(/\.[^.]*$/, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "file";
  return `${prefix}/${safeProject}/${random}-${base}`;
}