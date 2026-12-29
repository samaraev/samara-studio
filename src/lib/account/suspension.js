// Suspension is a server-side state, never a hidden button.
//
// The owner sets it on the customer record; every function that spends credits, queues work or
// creates content calls assertActive first. Reads stay available, so a suspended customer can still
// open their account page, see why, and reach support.

import { isOwner } from "../admin.js";

export const SUSPENSION_MESSAGE =
  "This account is suspended. Contact support to restore access.";

export function isSuspended(user) {
  return Boolean(user) && user.suspended === true && !isOwner(user);
}

export function assertActive(user) {
  if (!isSuspended(user)) return;
  throw Object.assign(new Error(SUSPENSION_MESSAGE), {
    status: 403,
    code: "ACCOUNT_SUSPENDED",
  });
}