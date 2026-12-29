// Server-only access to the engine credential environment. Base44 secrets are write-only: this module
// can ask whether ENGINE_TOKEN exists and can compare a candidate against it, but it can never read
// the value out to a caller, a log or a page. Nothing here returns a secret.

import { secrets } from "base44:runtime";
import { TOKEN_BYTES, generateEngineToken } from "@/lib/engine/credentials";

function readSecret(name) {
  try {
    const value = secrets.get(name);
    return typeof value === "string" ? value : "";
  } catch {
    return "";
  }
}

export function readEngineSecrets() {
  return {
    token: readSecret("ENGINE_TOKEN"),
    engineId: readSecret("ENGINE_ID"),
  };
}

export function isEngineTokenConfigured() {
  return Boolean(readEngineSecrets().token);
}

// A fresh 256-bit token from the platform's cryptographically secure generator. Never seeded from a
// timestamp, a record id or Math.random.
export function createEngineToken() {
  const bytes = new Uint8Array(TOKEN_BYTES);
  crypto.getRandomValues(bytes);
  return generateEngineToken(bytes);
}