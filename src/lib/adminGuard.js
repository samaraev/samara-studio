// The route-level operator gate for administrative pages.
//
// It runs in `beforeLoad`, before the page component renders, so a customer who types an admin URL
// never sees the page or its loading state. It is a convenience and a redirect, not the security
// boundary: the owner allowlist is server-only, and every admin server function checks it again.
// A non-operator gets notFound() rather than a redirect, so the app does not confirm that an
// administrative area exists.

import { notFound } from "@tanstack/react-router";
import { isOperator } from "@/lib/admin";

export function requireOperatorRoute({ context }) {
  if (!isOperator(context?.user)) throw notFound();
}