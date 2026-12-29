import { base44 } from "@/api/base44Client";

// Conversion events for the public site. Only the action and where it happened are recorded — never
// footage, never an email, never a credential.
export function track(eventName, properties = {}) {
  if (typeof window === "undefined") return;
  try {
    base44.analytics.track({ eventName, properties });
  } catch {
    /* analytics is never allowed to break a click */
  }
}