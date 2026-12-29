import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { requireOwner } from "@/lib/admin-middleware";
import { isOwner } from "@/lib/admin";
import { assertActive } from "@/lib/account/suspension";
import {
  CASE_CATEGORIES,
  CASE_PRIORITIES,
  CASE_STATUSES,
  appendReply,
  canOpenAnother,
  countOpen,
  customerView,
  filterCases,
  paginate,
} from "@/lib/support/cases";

// Customer support.
//
// A customer creates and reads their own cases through their own session, so the entity rules decide
// what they can see. Everything the owner does, and every reply the owner writes, goes through the
// service client only after the owner gate has passed.
//
// Internal notes are a separate entity with owner-only rules: they are never merged into a case, so
// no customer-facing read can carry one.

function asItems(page) {
  return Array.isArray(page) ? page : page?.items ?? [];
}

async function writeAudit(service, entry) {
  const { audit } = await import("@/lib/commerce/ledger.server");
  return audit(service, entry);
}

export const createSupportCase = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(
    z.object({
      subject: z.string().min(3).max(160),
      message: z.string().min(10).max(4000),
      category: z.enum(CASE_CATEGORIES),
      projectId: z.string().max(80).optional(),
      jobId: z.string().max(80).optional(),
      lang: z.enum(["en", "ru"]).default("en"),
    }),
  )
  .handler(async ({ data, context }) => {
    assertActive(context.user);
    const base44 = context.getBase44();
    const userId = context.user.id;

    const existing = asItems(
      await base44.entities.SupportCase.filter({ user_id: userId }, { limit: 50 }),
    );
    if (!canOpenAnother(existing)) {
      throw new Error(
        "You already have five open requests. Wait for a reply, or close one before opening another.",
      );
    }

    // A reference to a project is only kept when it is one of the caller's own.
    let projectId = "";
    if (data.projectId) {
      const project = await base44.entities.Project.get(data.projectId).catch(() => null);
      projectId = project?.id ?? "";
    }

    const record = await base44.entities.SupportCase.create({
      user_id: userId,
      email: context.user.email ?? "",
      full_name: context.user.full_name ?? "",
      subject: data.subject.trim(),
      category: data.category,
      message: data.message.trim(),
      project_id: projectId,
      job_id: data.jobId ?? "",
      status: "open",
      priority: "normal",
      replies: [],
      lang: data.lang,
    });

    return customerView(record);
  });

export const listMySupport = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const cases = asItems(
      await context
        .getBase44()
        .entities.SupportCase.filter(
          { user_id: context.user.id },
          { sort: "-created_date", limit: 100 },
        ),
    );
    return { cases: cases.map(customerView), open: countOpen(cases) };
  });

// One case. A customer only ever gets their own; a case that is not theirs is reported as missing so
// the app never confirms that someone else's case exists.
export const getSupportCase = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .validator(z.object({ caseId: z.string().min(1).max(80) }))
  .handler(async ({ data, context }) => {
    const service = context.getBase44().asServiceRole;
    const record = await service.entities.SupportCase.get(data.caseId).catch(() => null);
    if (!record) return null;

    const owner = isOwner(context.user);
    if (!owner && record.user_id !== context.user.id) return null;

    const notes = owner
      ? asItems(
          await service.entities.SupportNote.filter(
            { case_id: record.id },
            { sort: "-created_date", limit: 100 },
          ),
        )
      : [];

    return {
      case: customerView(record),
      notes,
      owner,
      customer: owner
        ? { id: record.user_id, email: record.email, full_name: record.full_name }
        : null,
    };
  });

// A customer replying to their own case. The write uses the service client because a case's update
// rule belongs to the owner, and ownership is checked here before anything is written.
export const replyToSupportCase = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ caseId: z.string().min(1).max(80), message: z.string().min(2).max(4000) }))
  .handler(async ({ data, context }) => {
    assertActive(context.user);
    const service = context.getBase44().asServiceRole;
    const record = await service.entities.SupportCase.get(data.caseId).catch(() => null);
    if (!record) throw new Error("That request no longer exists.");

    const owner = isOwner(context.user);
    if (!owner && record.user_id !== context.user.id) {
      throw new Error("That request no longer exists.");
    }

    const at = new Date().toISOString();
    const replies = appendReply(record.replies, {
      author: owner ? "support" : "customer",
      email: context.user.email ?? "",
      body: data.message,
      at,
    });
    // A customer writing back on a finished case reopens it, so a reply is never lost.
    const status = !owner && ["resolved", "closed"].includes(record.status) ? "open" : record.status;

    const updated = await service.entities.SupportCase.update(record.id, {
      replies,
      status,
      last_reply_at: at,
      resolved_at: status === "resolved" ? record.resolved_at ?? at : record.resolved_at,
    });
    return customerView(updated);
  });

// The owner queue: every case, filtered and paginated on the server.
export const listSupportQueue = createServerFn({ method: "GET" })
  .middleware([requireUser, requireOwner])
  .validator(
    z.object({
      status: z.enum(["all", ...CASE_STATUSES]).default("all"),
      priority: z.enum(["all", ...CASE_PRIORITIES]).default("all"),
      query: z.string().max(120).default(""),
      page: z.number().int().min(1).max(500).default(1),
    }),
  )
  .handler(async ({ data, context }) => {
    const service = context.getBase44().asServiceRole;
    const cases = asItems(
      await service.entities.SupportCase.list({ sort: "-created_date", limit: 300 }),
    );
    const counts = {
      all: cases.length,
      open: cases.filter((item) => item.status === "open").length,
      in_progress: cases.filter((item) => item.status === "in_progress").length,
      resolved: cases.filter((item) => item.status === "resolved").length,
      closed: cases.filter((item) => item.status === "closed").length,
    };
    const filtered = filterCases(cases, {
      status: data.status,
      priority: data.priority,
      query: data.query,
    });
    const page = paginate(filtered, data.page, 20);
    return {
      ...page,
      counts,
      scanned: cases.length,
      capped: cases.length >= 300,
    };
  });

// Every owner change is one audited action: status, priority, a customer-visible reply, an internal
// note or the resolution. The reason is stored with the event.
export const updateSupportCase = createServerFn({ method: "POST" })
  .middleware([requireUser, requireOwner])
  .validator(
    z.object({
      caseId: z.string().min(1).max(80),
      status: z.enum(CASE_STATUSES).optional(),
      priority: z.enum(CASE_PRIORITIES).optional(),
      reply: z.string().max(4000).optional(),
      internalNote: z.string().max(4000).optional(),
      resolution: z.string().max(2000).optional(),
      reason: z.string().max(400).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const service = context.getBase44().asServiceRole;
    const record = await service.entities.SupportCase.get(data.caseId).catch(() => null);
    if (!record) throw new Error("That request no longer exists.");

    const at = new Date().toISOString();
    const patch = {};
    if (data.status) {
      patch.status = data.status;
      patch.resolved_at = data.status === "resolved" ? record.resolved_at ?? at : null;
    }
    if (data.priority) patch.priority = data.priority;
    if (data.resolution !== undefined) patch.resolution = data.resolution;
    if (data.reply && data.reply.trim()) {
      patch.replies = appendReply(record.replies, {
        author: "support",
        email: context.user.email ?? "",
        body: data.reply.trim(),
        at,
      });
      patch.last_reply_at = at;
    }

    const updated = Object.keys(patch).length
      ? await service.entities.SupportCase.update(record.id, patch)
      : record;

    if (data.internalNote && data.internalNote.trim()) {
      await service.entities.SupportNote.create({
        case_id: record.id,
        author_email: context.user.email ?? "",
        body: data.internalNote.trim(),
        kind: "internal",
      });
    }

    await writeAudit(service, {
      actor_id: context.user.id,
      actor_email: context.user.email ?? "",
      action: "support.update",
      target_type: "SupportCase",
      target_id: record.id,
      summary: [
        data.status ? `status ${data.status}` : "",
        data.priority ? `priority ${data.priority}` : "",
        data.reply ? "customer reply" : "",
        data.internalNote ? "internal note" : "",
        data.resolution !== undefined ? "resolution" : "",
      ]
        .filter(Boolean)
        .join(", "),
      result: "ok",
      details: {
        reason: data.reason ?? "",
        status: data.status ?? "",
        priority: data.priority ?? "",
        customer_id: record.user_id ?? "",
      },
    });

    return { case: customerView(updated) };
  });