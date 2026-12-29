// The route-level owner gate for administrative pages.
//
// It runs in `beforeLoad`, before the page component renders, so a customer who types an admin URL
// never sees the page or its loading state. It is a convenience and a redirect, not the security
// boundary: every admin server function checks the same rule again on the server, and the entity
// rules refuse the caller too. A non-owner gets notFound() rather than a redirect, so the app does
// not confirm that an administrative area exists.

import { notFound } from "@tanstack/react-router";
import { isOwner } from "@/lib/admin";

export function requireOwnerRoute({ context }) {
  if (!isOwner(context?.user)) throw notFound();
}