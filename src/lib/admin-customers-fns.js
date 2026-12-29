import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { requireOwner } from "@/lib/admin-middleware";
import { isOwner } from "@/lib/admin";
import { accountState } from "@/lib/commerce/credits";
import {
  CUSTOMER_WINDOW,
  customerRow,
  filterCustomers,
  latestActivity,
  paginateCustomers,
} from "@/lib/admin/customers";
import { customerView } from "@/lib/support/cases";

// The customer directory and one customer's record.
//
// Everything is read with the service client because a customer's own rows are not the owner's, and
// every function here is behind the server-side owner gate. No footage is returned: the detail page
// carries names, statuses and numbers, never a media URL.

function asItems(page) {
  return Array.isArray(page) ? page : page?.items ?? [];
}

function tally(list, key) {
  const map = new Map();
  for (const item of list) {
    const id = item?.[key];
    if (!id) continue;
    map.set(id, (map.get(id) ?? 0) + 1);
  }
  return map;
}

async function findUser(service, userId) {
  const direct = await service.entities.User.get(userId).catch(() => null);
  if (direct) return direct;
  const page = await service.entities.User.list({ limit: CUSTOMER_WINDOW }).catch(() => ({ items: [] }));
  return asItems(page).find((user) => user.id === userId) ?? null;
}

export const listCustomers = createServerFn({ method: "GET" })
  .middleware([requireUser, requireOwner])
  .validator(
    z.object({
      query: z.string().max(120).default(""),
      page: z.number().int().min(1).max(500).default(1),
    }),
  )
  .handler(async ({ data, context }) => {
    const service = context.getBase44().asServiceRole;
    const [usersPage, projectsPage, jobsPage, accountsPage] = await Promise.all([
      service.entities.User.list({ sort: "-created_date", limit: CUSTOMER_WINDOW }),
      service.entities.Project.list({ sort: "-created_date", limit: 500 }),
      service.entities.RenderJob.list({ sort: "-created_date", limit: 500 }),
      service.entities.TokenAccount.list({ limit: CUSTOMER_WINDOW }),
    ]);

    const users = asItems(usersPage);
    const projects = asItems(projectsPage);
    const jobs = asItems(jobsPage);
    const accounts = asItems(accountsPage);

    const projectCount = tally(projects, "created_by_id");
    const jobCount = tally(jobs, "created_by_id");
    const failedCount = tally(
      jobs.filter((job) => job.status === "failed"),
      "created_by_id",
    );
    const accountByUser = new Map(accounts.map((account) => [account.user_id, account]));
    const lastByUser = new Map();
    for (const record of [...projects, ...jobs]) {
      const id = record.created_by_id;
      if (!id) continue;
      const stamp = record.updated_date ?? record.created_date;
      const current = lastByUser.get(id);
      if (!current || new Date(stamp).getTime() > new Date(current).getTime()) {
        lastByUser.set(id, stamp);
      }
    }

    const rows = users.map((user) =>
      customerRow({
        user,
        projects: projectCount.get(user.id) ?? 0,
        jobs: jobCount.get(user.id) ?? 0,
        failed: failedCount.get(user.id) ?? 0,
        wallet: accountByUser.get(user.id) ?? {},
        lastActivity: latestActivity([lastByUser.get(user.id), user.updated_date]),
      }),
    );

    const page = paginateCustomers(filterCustomers(rows, data.query), data.page);
    return {
      ...page,
      scanned: users.length,
      capped: users.length >= CUSTOMER_WINDOW,
    };
  });

export const getCustomerDetail = createServerFn({ method: "GET" })
  .middleware([requireUser, requireOwner])
  .validator(z.object({ userId: z.string().min(1).max(80) }))
  .handler(async ({ data, context }) => {
    const service = context.getBase44().asServiceRole;
    const user = await findUser(service, data.userId);
    if (!user) return null;

    const commerce = await import("@/lib/commerce/ledger.server");
    const settings = await commerce.readSettings(service);

    const [projectsPage, jobsPage, casesPage, auditPage, account, transactions, orders] =
      await Promise.all([
        service.entities.Project.filter(
          { created_by_id: user.id },
          { sort: "-created_date", limit: 100 },
        ),
        service.entities.RenderJob.filter(
          { created_by_id: user.id },
          { sort: "-created_date", limit: 100 },
        ),
        service.entities.SupportCase.filter(
          { user_id: user.id },
          { sort: "-created_date", limit: 50 },
        ),
        service.entities.AuditLog.filter(
          { target_id: user.id },
          { sort: "-created_date", limit: 30 },
        ),
        commerce.accountFor(service, user.id, { email: user.email, currency: settings.currency }),
        commerce.listTransactions(service, user.id, 100),
        commerce.listOrders(service, user.id, 50),
      ]);

    const projects = asItems(projectsPage);
    const jobs = asItems(jobsPage);
    const state = accountState(account);

    return {
      customer: customerRow({
        user,
        projects: projects.length,
        jobs: jobs.length,
        failed: jobs.filter((job) => job.status === "failed").length,
        wallet: account,
        lastActivity: latestActivity([user.updated_date, user.created_date]),
      }),
      wallet: {
        balance: state.balance,
        reserved: state.reserved,
        available: state.available,
        lifetime_purchased: Number(account?.lifetime_purchased ?? 0),
        lifetime_spent: Number(account?.lifetime_spent ?? 0),
        currency: settings.currency ?? "EUR",
      },
      projects: projects.map((project) => ({
        id: project.id,
        name: project.name,
        status: project.status,
        mode: project.mode,
        created_date: project.created_date,
        duration_seconds: project.duration_seconds ?? 0,
      })),
      jobs: jobs.map((job) => ({
        id: job.id,
        project_id: job.project_id,
        kind: job.kind,
        status: job.status,
        stage: job.stage ?? "",
        error: job.error ?? "",
        created_date: job.created_date,
        completed_at: job.completed_at ?? null,
      })),
      cases: asItems(casesPage).map(customerView),
      transactions,
      orders,
      audit: asItems(auditPage),
    };
  });

// Suspension is a server-side state on the customer record. It is refused for the owner and for the
// caller's own account, and every change is audited with the reason the owner gave.
export const setCustomerSuspension = createServerFn({ method: "POST" })
  .middleware([requireUser, requireOwner])
  .validator(
    z.object({
      userId: z.string().min(1).max(80),
      suspended: z.boolean(),
      reason: z.string().max(400).default(""),
    }),
  )
  .handler(async ({ data, context }) => {
    if (data.userId === context.user.id) {
      throw new Error("You cannot suspend your own account.");
    }
    if (data.suspended && data.reason.trim().length < 3) {
      throw new Error("Give a reason for the suspension. It is stored with the audit event.");
    }

    const service = context.getBase44().asServiceRole;
    const user = await findUser(service, data.userId);
    if (!user) throw new Error("That customer no longer exists.");
    if (isOwner(user)) throw new Error("The workspace owner cannot be suspended.");

    const at = new Date().toISOString();
    await service.entities.User.update(user.id, {
      suspended: data.suspended,
      suspended_at: data.suspended ? at : null,
      suspended_reason: data.suspended ? data.reason.trim() : "",
    });

    const { audit } = await import("@/lib/commerce/ledger.server");
    await audit(service, {
      actor_id: context.user.id,
      actor_email: context.user.email ?? "",
      action: data.suspended ? "customer.suspend" : "customer.restore",
      target_type: "User",
      target_id: user.id,
      summary: data.suspended
        ? `Account suspended: ${data.reason.trim()}`
        : "Account restored",
      result: "ok",
      details: { reason: data.reason.trim(), email: user.email ?? "" },
    });

    return { suspended: data.suspended, at };
  });