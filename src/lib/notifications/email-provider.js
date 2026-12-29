// The email hand-off for customer notifications.
//
// No provider is connected, so `sendCustomerEmail` reports "not_delivered" and never
// pretends otherwise. When a provider is connected (SendEmail integration or an HTTP API),
// implement it here — the caller already passes the rendered subject and body, the
// customer's language and the notification kind.

export const EMAIL_PROVIDER_STATUS = "not_connected";

export async function sendCustomerEmail({ to, subject, body, lang, kind }) {
  return {
    delivered: false,
    status: "pending_provider",
    reason: "No email provider is connected to this app.",
    to: to ?? null,
    subject: subject ?? null,
    body: body ?? null,
    lang: lang ?? "en",
    kind: kind ?? null,
  };
}