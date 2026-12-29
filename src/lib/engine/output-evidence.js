// Output evidence: what proves a finished video really exists, and how far it got.
//
// A measured output duration is a claim about a render, not proof of a delivered file. This module
// turns what the engine declared plus what object storage confirms into a verdict, and names the
// furthest lifecycle stage the job actually reached:
//
//   render_completed → upload_completed → output_verified → customer_delivered
//
// `customer_delivered` is informational. A customer downloading a file proves nothing about whether
// the engine produced and uploaded it, so it is never a settlement condition.
//
// Two independent checks stand behind `output_verified`, and they answer different questions:
//   storage  — is there an object with that key, at that size, with that digest? It proves presence
//              and never decodability, so it cannot say the file is a playable video.
//   probe    — the engine's own FFprobe inspection of the file it wrote: container readable, video
//              stream present, duration, resolution, frame rate, audio stream when required. Only the
//              engine can run this, and the control plane can only check that the probe agrees with
//              the declaration it accompanies.
// Neither substitutes for the other, so a completion needs both.
//
// Pure: the storage probe is injected, so the endpoint (a real HEAD against the bucket) and the
// synthetic harness (an in-memory map) drive exactly the same rules.

import { KINDS } from "./telemetry-contract.js";

export const OUTPUT_STAGES = ["render_completed", "upload_completed", "output_verified", "customer_delivered"];

const SHA256_HEX = /^[0-9a-f]{64}$/i;

export const EVIDENCE_PROBLEMS = {
  render_not_reported: "The engine did not confirm the render finished.",
  output_duration_missing: "No measured output duration was reported.",
  upload_not_reported: "The engine did not confirm the upload finished.",
  output_object_key_missing: "No output object key was reported.",
  output_size_missing: "No output file size was reported.",
  output_checksum_missing: "No output checksum was reported.",
  output_checksum_malformed: "The output checksum is not a SHA-256 digest.",
  output_object_missing: "The output object is not in storage.",
  output_size_mismatch: "The stored object is a different size from the reported file.",
  output_checksum_mismatch: "The stored object's checksum differs from the reported one.",
  output_not_readable: "The output was reported or found unreadable.",
  storage_not_checked: "Storage did not confirm the object.",
  storage_not_configured: "Object storage is not configured, so the output cannot be confirmed.",
  storage_error: "Storage could not be reached to confirm the output.",
  probe_not_reported: "The engine did not report a post-render probe of the output file.",
  probe_failed: "The engine's own FFprobe inspection of the output failed.",
  probe_video_missing: "The probed file has no video stream.",
  probe_audio_missing: "The probed file has no audio stream, though audio was required.",
  probe_size_missing: "The probe reported no output file size.",
  probe_size_mismatch: "The probed file size differs from the uploaded object.",
  probe_duration_missing: "The probe reported no duration.",
  probe_duration_mismatch: "The probed duration differs from the reported output duration.",
  probe_container_mismatch: "The probed container differs from the reported container.",
  probe_resolution_mismatch: "The probed resolution differs from the reported output resolution.",
  probe_fps_mismatch: "The probed frame rate differs from the reported output frame rate.",
};

function fieldOf(fields, key) {
  const field = fields?.[key];
  return field && field.kind === KINDS.measured ? field : null;
}

function measuredNumber(fields, key) {
  const field = fieldOf(fields, key);
  return typeof field?.value === "number" ? field.value : null;
}

function measuredText(fields, key) {
  const field = fieldOf(fields, key);
  return typeof field?.value === "string" && field.value ? field.value : null;
}

function declaredBoolean(fields, key) {
  const field = fieldOf(fields, key);
  return typeof field?.value === "boolean" ? field.value : null;
}

// The storage probe's contract, in one place. Every field is optional: an absent value means the
// bucket did not tell us, never that it agreed.
//   { checked: false, error }                          the check could not run
//   { checked: true, exists, size, sha256, readable }  what the bucket reported
function storageView(storage) {
  if (!storage || storage.checked !== true) {
    return {
      checked: false,
      error: storage?.error ?? "storage_not_checked",
      exists: null,
      size: null,
      sha256: null,
      readable: null,
    };
  }
  return {
    checked: true,
    error: null,
    exists: storage.exists === true,
    size: typeof storage.size === "number" ? storage.size : null,
    sha256: typeof storage.sha256 === "string" && storage.sha256 ? storage.sha256.toLowerCase() : null,
    readable: storage.readable === false ? false : null,
  };
}

// The engine's own inspection of the file. It is a declaration the control plane cannot reproduce:
// nothing here decodes the video, so this checks that the probe is present and consistent with the
// numbers the same report claims, and never pretends to have watched the file.
function probeCheck({ fields, duration, size, container, width, height, fps }) {
  const ok = declaredBoolean(fields, "probe_ok");
  const probe = {
    checked: ok === true,
    container: measuredText(fields, "probe_container"),
    video_streams: measuredNumber(fields, "probe_video_streams"),
    audio_streams: measuredNumber(fields, "probe_audio_streams"),
    duration_seconds: measuredNumber(fields, "probe_duration_seconds"),
    width: measuredNumber(fields, "probe_width"),
    height: measuredNumber(fields, "probe_height"),
    fps: measuredNumber(fields, "probe_fps"),
    size_bytes: measuredNumber(fields, "probe_size_bytes"),
    // A silent deliverable is legitimate, but it has to be declared: an absent audio stream is a
    // failure unless the report says audio was not required.
    audio_required: declaredBoolean(fields, "audio_required") !== false,
  };

  const problems = [];
  const note = (code, detail = "") => problems.push({ code, message: EVIDENCE_PROBLEMS[code] ?? code, detail });

  if (ok === null) {
    note("probe_not_reported");
    return { probe, problems };
  }
  if (ok !== true) {
    note("probe_failed");
    return { probe, problems };
  }

  if (!(typeof probe.video_streams === "number" && probe.video_streams >= 1)) note("probe_video_missing");

  if (!(typeof probe.size_bytes === "number" && probe.size_bytes > 0)) {
    note("probe_size_missing");
  } else if (typeof size === "number" && probe.size_bytes !== size) {
    note("probe_size_mismatch", `${probe.size_bytes} != ${size}`);
  }

  if (!(typeof probe.duration_seconds === "number" && probe.duration_seconds > 0)) {
    note("probe_duration_missing");
  } else if (
    typeof duration === "number" &&
    Math.abs(probe.duration_seconds - duration) > Math.max(1, duration * 0.02)
  ) {
    note("probe_duration_mismatch", `${probe.duration_seconds} != ${duration}`);
  }

  if (container && probe.container && container.toLowerCase() !== probe.container.toLowerCase()) {
    note("probe_container_mismatch", `${probe.container} != ${container}`);
  }

  const widthDiffers = typeof width === "number" && typeof probe.width === "number" && probe.width !== width;
  const heightDiffers = typeof height === "number" && typeof probe.height === "number" && probe.height !== height;
  if (widthDiffers || heightDiffers) {
    note("probe_resolution_mismatch", `${probe.width}x${probe.height} != ${width}x${height}`);
  }

  if (typeof fps === "number" && typeof probe.fps === "number" && Math.abs(probe.fps - fps) > 0.5) {
    note("probe_fps_mismatch", `${probe.fps} != ${fps}`);
  }

  if (probe.audio_required && !(typeof probe.audio_streams === "number" && probe.audio_streams >= 1)) {
    note("probe_audio_missing");
  }

  return { probe, problems };
}

// `report` is a normalized report (fields map) or an attempt record (stored telemetry map).
export function outputEvidence({ report = null, attempt = null, storage = null, delivered = null } = {}) {
  const source = report ?? attempt ?? {};
  const fields = source.fields ?? source.telemetry ?? {};
  const outcome = source.outcome ?? null;
  const object = storageView(storage);

  const duration = measuredNumber(fields, "output_duration_seconds");
  const objectKey = measuredText(fields, "output_object_key");
  const size = measuredNumber(fields, "output_size_bytes");
  const checksum = measuredText(fields, "output_sha256");
  const readable = declaredBoolean(fields, "output_readable");
  const renderDone = declaredBoolean(fields, "render_completed");
  const uploadDone = declaredBoolean(fields, "upload_completed");

  const problems = [];
  const note = (code, detail = "") => problems.push({ code, message: EVIDENCE_PROBLEMS[code] ?? code, detail });

  // Stage 1: the engine says the render finished, and a duration backs the claim up.
  let renderCompleted = false;
  if (outcome === "completed") {
    if (renderDone !== true) note("render_not_reported");
    if (!(typeof duration === "number" && duration > 0)) note("output_duration_missing");
    renderCompleted = renderDone === true && typeof duration === "number" && duration > 0;
  }

  // Stage 2: the file exists as an object with a size and a digest.
  let uploadCompleted = false;
  if (renderCompleted) {
    if (uploadDone !== true) note("upload_not_reported");
    if (!objectKey) note("output_object_key_missing");
    if (!(typeof size === "number" && size > 0)) note("output_size_missing");
    if (!checksum) note("output_checksum_missing");
    else if (!SHA256_HEX.test(checksum)) note("output_checksum_malformed");
    uploadCompleted =
      uploadDone === true &&
      Boolean(objectKey) &&
      typeof size === "number" &&
      size > 0 &&
      Boolean(checksum) &&
      SHA256_HEX.test(checksum);
  }

  const probeResult = probeCheck({
    fields,
    duration,
    size,
    container: measuredText(fields, "output_container"),
    width: measuredNumber(fields, "output_width"),
    height: measuredNumber(fields, "output_height"),
    fps: measuredNumber(fields, "output_fps"),
  });

  // Stage 3: storage independently confirms the object it holds is the object reported, and the
  // engine's own probe of that file is present and consistent. Both are required.
  let verified = false;
  if (uploadCompleted) {
    if (!object.checked) {
      note(object.error === "storage_not_configured" ? "storage_not_configured" : object.error === "storage_error" ? "storage_error" : "storage_not_checked");
    } else if (!object.exists) {
      note("output_object_missing");
    } else {
      if (object.size !== null && object.size !== size) note("output_size_mismatch", `${object.size} != ${size}`);
      // A digest is only compared when the bucket actually exposes one; an absent digest is recorded
      // as uncompared rather than assumed to match.
      const compared = Boolean(object.sha256);
      if (compared && object.sha256 !== checksum.toLowerCase()) note("output_checksum_mismatch");
      if (readable === false || object.readable === false) note("output_not_readable");
      // The probe is only consulted once storage has confirmed the object: asking the engine's own
      // inspection to stand in for a missing upload would defeat the point.
      if (problems.length === 0) problems.push(...probeResult.problems);
      verified = problems.length === 0;
    }
  }

  return finish({
    outcome,
    problems,
    stages: {
      render_completed: renderCompleted,
      upload_completed: uploadCompleted,
      output_verified: verified,
      customer_delivered: verified && delivered === true,
    },
    object,
    probe: probeResult.probe,
    checks: {
      checksum_compared: Boolean(object.sha256) && Boolean(checksum),
      size_compared: object.size !== null && typeof size === "number",
      probe_checked: probeResult.probe.checked,
    },
  });
}

function finish({ outcome, problems, stages, object, probe, checks }) {
  const reached = [...OUTPUT_STAGES].reverse().find((stage) => stages[stage]) ?? null;
  const disposition =
    outcome === "failed"
      ? "failed"
      : outcome === "cancelled"
        ? "interrupted"
        : outcome === "partial"
          ? "partial"
          : outcome === "completed"
            ? stages.output_verified
              ? "complete"
              : "unverified"
            : "unknown";

  return {
    disposition,
    // What the engine alone claimed, before storage was consulted. Only the `job_status` billing
    // policy may settle on this, and only when the operator has deliberately chosen it.
    declared_complete: stages.upload_completed === true,
    verified: stages.output_verified === true,
    reason: stages.output_verified
      ? "output_verified"
      : problems[0]?.code ?? (disposition === "failed" ? "output_failed" : "final_output_not_reported"),
    stages,
    reached,
    problems,
    storage: object,
    probe,
    checks,
  };
}

// A probe result for a key the report did not name, or one storage refused to look at.
export function uncheckedStorage(reason = "storage_not_checked") {
  return { checked: false, error: reason };
}

// What the engine must declare for evidence to be even considered. Exported so the contract document
// and the endpoint agree on the same list.
export const REQUIRED_EVIDENCE_FIELDS = [
  "output_duration_seconds",
  "output_object_key",
  "output_size_bytes",
  "output_sha256",
  "render_completed",
  "upload_completed",
  "probe_ok",
  "probe_video_streams",
  "probe_duration_seconds",
  "probe_size_bytes",
];