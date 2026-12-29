// Administrator-only engine credential management. Every export requires a signed-in caller and then
// checks the admin role; a customer or an ordinary operator is refused before anything is read.
//
// The plaintext token exists in exactly two places: the response of generateEngineCredential, which
// returns it once to the administrator who asked for it, and the administrator's own clipboard. It is
// never written to an entity, a log, a telemetry record or a URL.

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { requireOperator } from "@/lib/admin-middleware";
import {
  activationPlan,
  assertAdmin,
  credentialSummary,
  credentialView,
  nextPendingSupersede,
  revocationPlan,
  secureCompare,
  tokenHint,
} from "@/lib/engine/credentials";
import { createEngineToken, readEngineSecrets } from "@/lib/engine/credentials.server";

function asItems(page) {
  return Array.isArray(page) ? page : page?.items ?? [];
}

async function listCredentials(service) {
  return asItems(
    await service.entities.EngineCredential.list({ sort: "-created_date", limit: 50 }),
  );
}

// Configured state, pinning, the active record and the full history. No secret value is returned.
export const getEngineCredentials = createServerFn({ method: "GET" })
  .middleware([requireUser, requireOperator])
  .handler(async ({ context }) => {
    assertAdmin(context.user);
    const service = context.getBase44().asServiceRole;
    const { token, engineId } = readEngineSecrets();
    const records = await listCredentials(service);
    return {
      configured: Boolean(token),
      pinned: Boolean(engineId),
      pinnedEngineId: engineId,
      credentials: records.map(credentialView),
      summary: credentialSummary(records, { configured: Boolean(token), pinnedEngineId: engineId }),
    };
  });

// Generates a new token and records only its hint. The value is returned once, in this response.
export const generateEngineCredential = createServerFn({ method: "POST" })
  .middleware([requireUser, requireOperator])
  .validator(
    z.object({
      engineId: z.string().max(120).optional(),
      note: z.string().max(300).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    assertAdmin(context.user);
    const service = context.getBase44().asServiceRole;
    const token = createEngineToken();
    const { engineId: pinnedEngineId } = readEngineSecrets();
    const existing = await listCredentials(service);
    const supersede = nextPendingSupersede(existing);
    const now = new Date().toISOString();

    const created = await service.entities.EngineCredential.create({
      hint: tokenHint(token),
      status: "pending",
      engine_id: (data.engineId ?? "").trim() || pinnedEngineId,
      created_by_email: context.user.email,
      note: (data.note ?? "").trim(),
    });

    if (supersede.length) {
      await service.entities.EngineCredential.bulkUpdate(
        supersede.map((id) => ({ id, status: "superseded", superseded_at: now })),
      );
    }

    return { token, credential: credentialView(created) };
  });

// Compares a candidate with the configured secret in constant time and reports only a boolean.
// With activate=true and a match, the pending record becomes active and the previous one superseded.
export const verifyEngineCredential = createServerFn({ method: "POST" })
  .middleware([requireUser, requireOperator])
  .validator(
    z.object({
      token: z.string().min(20).max(200),
      credentialId: z.string().optional(),
      activate: z.boolean().default(false),
    }),
  )
  .handler(async ({ data, context }) => {
    assertAdmin(context.user);
    const { token: configured, engineId } = readEngineSecrets();
    if (!configured) {
      return { configured: false, matches: false, activated: false, reason: "engine_token_not_configured" };
    }

    const matches = secureCompare(configured, data.token.trim());
    if (!matches) {
      return { configured: true, matches: false, activated: false, reason: "token_mismatch" };
    }
    if (!data.activate) {
      return {
        configured: true,
        matches: true,
        activated: false,
        reason: "",
        pinned: Boolean(engineId),
        engineId,
      };
    }

    const service = context.getBase44().asServiceRole;
    const records = await listCredentials(service);
    const target = data.credentialId
      ? records.find((record) => record.id === data.credentialId) ?? null
      : records.find((record) => record.status === "pending") ?? null;
    if (!target) {
      return { configured: true, matches: true, activated: false, reason: "no_pending_credential" };
    }

    const plan = activationPlan(records, target.id);
    if (!plan.ok) {
      return { configured: true, matches: true, activated: false, reason: plan.reason };
    }

    const now = new Date().toISOString();
    const updated = await service.entities.EngineCredential.update(target.id, {
      status: "active",
      activated_at: now,
      engine_id: target.engine_id || engineId,
    });
    if (plan.supersede.length) {
      await service.entities.EngineCredential.bulkUpdate(
        plan.supersede.map((id) => ({ id, status: "superseded", superseded_at: now })),
      );
    }

    return { configured: true, matches: true, activated: true, reason: "", credential: credentialView(updated) };
  });

// Records the revocation. It cannot clear the Base44 secret, so the response says whether the secret
// is still configured: until it is cleared or replaced, the old token still authenticates.
export const revokeEngineCredential = createServerFn({ method: "POST" })
  .middleware([requireUser, requireOperator])
  .validator(
    z.object({
      credentialId: z.string().min(1),
      reason: z.string().max(300).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    assertAdmin(context.user);
    const service = context.getBase44().asServiceRole;
    const records = await listCredentials(service);
    const plan = revocationPlan(records, data.credentialId);
    if (!plan.ok) {
      throw new Error("This credential cannot be revoked.");
    }

    const updated = await service.entities.EngineCredential.update(data.credentialId, {
      status: "revoked",
      revoked_at: new Date().toISOString(),
      revoked_reason: (data.reason ?? "").trim(),
    });

    return {
      revoked: true,
      credential: credentialView(updated),
      configured: Boolean(readEngineSecrets().token),
    };
  });