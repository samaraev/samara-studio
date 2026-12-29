// The server-side operator gate. Applied after requireUser to every administrative server function:
//
//   createServerFn({ method: "POST" }).middleware([requireUser, requireOperator]).handler(...)
//
// `context.user` comes from the session, so the decision never depends on the caller's browser
// state, a query parameter or a hidden button. A refusal is a 403 with no data in the response.

import { createMiddleware } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import { secrets } from "base44:runtime";
import { OWNER_ENV, forbidden, isOperator, parseOwners } from "@/lib/admin";

function configuredOwners() {
  try {
    return parseOwners(secrets.get(OWNER_ENV));
  } catch {
    return [];
  }
}

export const requireOperator = createMiddleware({ type: "function" }).server(async ({ next, context }) => {
  if (!isOperator(context.user, { owners: configuredOwners() })) {
    setResponseStatus(403);
    throw forbidden();
  }
  return next({ context: { operator: context.user } });
});