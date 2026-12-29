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

  // Stage 3: storage independently confirms the object it holds is the object reported.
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
    checks: {
      checksum_compared: Boolean(object.sha256) && Boolean(checksum),
      size_compared: object.size !== null && typeof size === "number",
    },
  });
}

function finish({ outcome, problems, stages, object, checks }) {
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
];