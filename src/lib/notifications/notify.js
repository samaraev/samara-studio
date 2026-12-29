// Customer notifications, in-app and (prepared) email.
//
// There is no email provider connected to this app, so nothing here claims to send email:
// each notification is stored in the app with email_status "pending_provider" and the
// provider interface in ./email-provider.js documents the hand-off point.
//
// The module holds no secret: it writes through the service client its caller passes.

import { dedupeKey, notificationMessage } from "./messages";

function asItems(page) {
  return Array.isArray(page) ? page : page?.items ?? [];
}

export async function notifyCustomer({
  service,
  kind,
  user,
  projectId = null,
  projectName = "",
  link = null,
  lang = "en",
  dedupeId = null,
  vars = {},
  note = "",
}) {
  if (!service || !user?.id || !kind) return { created: false, reason: "invalid" };
  const key = dedupeKey(kind, dedupeId);
  const existing = asItems(
    await service.entities.CustomerNotification.filter(
      { dedupe_key: key, user_id: user.id },
      { limit: 1 },
    ),
  );
  if (existing.length) return { created: false, duplicate: true, id: existing[0].id };

  const { title, body } = notificationMessage(kind, lang, { project: projectName, ...vars });
  const record = await service.entities.CustomerNotification.create({
    user_id: user.id,
    email: user.email ?? "",
    kind,
    lang,
    title,
    body,
    project_id: projectId ?? "",
    project_name: projectName ?? "",
    link: link ?? (projectId ? `/projects/${projectId}` : ""),
    status: "unread",
    channel: "in_app",
    email_status: "pending_provider",
    dedupe_key: key,
    note,
  });
  return { created: true, id: record.id };
}

export async function markNotificationsRead({ service, userId }) {
  if (!service || !userId) return { updated: 0 };
  const unread = asItems(
    await service.entities.CustomerNotification.filter(
      { user_id: userId, status: "unread" },
      { limit: 50 },
    ),
  );
  if (!unread.length) return { updated: 0 };
  await service.entities.CustomerNotification.bulkUpdate(
    unread.map((item) => ({ id: item.id, status: "read", read_at: new Date().toISOString() })),
  );
  return { updated: unread.length };
}