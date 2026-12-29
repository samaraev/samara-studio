// The server-side owner gate. Applied after requireUser to every administrative server function:
//
//   createServerFn({ method: "POST" }).middleware([requireUser, requireOwner]).handler(...)
//
// `context.user` comes from the session, so the decision never depends on the caller's browser
// state, a query parameter, a payload or a hidden button. A refusal is a 403 with no data in the
// response. There is no environment allowlist and no role fallback: the session email is the only
// thing that decides.

import { createMiddleware } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import { forbidden, isOwner } from "@/lib/admin";

export const requireOwner = createMiddleware({ type: "function" }).server(async ({ next, context }) => {
  if (!isOwner(context.user)) {
    setResponseStatus(403);
    throw forbidden();
  }
  return next({ context: { owner: context.user } });
});