// Operator action for the recovery sweep: finish the attempts whose reconciliation was interrupted.
//
// Separate from the dashboard load so the operator can also run it by hand after a crash, and so the
// sweep has exactly one entry point that is admin-only.

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { requireOwner } from "@/lib/admin-middleware";
import { isOwner } from "@/lib/admin";
import { recoverAttempts } from "@/lib/engine/recovery.server";
import { readSettings } from "@/lib/commerce/ledger.server";

export const runEngineRecovery = createServerFn({ method: "POST" })
  .middleware([requireUser, requireOwner])
  .validator(z.object({ limit: z.number().int().min(1).max(50).optional() }).optional())
  .handler(async ({ data, context }) => {
    if (!isOwner(context.user)) {
      throw new Error("Only the workspace owner can run engine recovery.");
    }
    const service = context.getBase44().asServiceRole;
    return recoverAttempts({
      service,
      settings: await readSettings(service),
      limit: data?.limit ?? 25,
      actorEmail: context.user.email,
    });
  });