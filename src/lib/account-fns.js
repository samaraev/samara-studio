import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireUser } from "@/lib/auth-middleware";
import { isOwner } from "@/lib/admin";
import { accountState } from "@/lib/commerce/credits";
import { buildAccountExport } from "@/lib/account/data-export";
import { CLOSURE_CONFIRMATION, closureBlockers, confirmsClosure } from "@/lib/account/closure";

// The customer's own account: what it holds, what it can be exported to, and how it is closed.
//
// Every read here is scoped by the authenticated session's user id, never by a value from the
// browser. Records the processing machine writes (proposals, notifications, orders, the ledger) are
// read with the service role but always filtered to this caller's own rows.

const OWN_ROWS = 500;

function asItems(page) {
  return Array.isArray(page) ? page : page?.items ?? [];
}

function publicProfile(user) {
  return {
    id: user?.id ?? "",
    email: user?.email ?? "",
    full_name: user?.full_name ?? "",
    role: user?.role ?? "user",
    language: user?.language ?? "en",
    member_since: user?.created_date ?? null,
    account_closed: user?.account_closed === true,
    suspended: user?.suspended === true,
    deletion_requested_at: user?.deletion_requested_at ?? null,
  };
}

export const getAccountOverview = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const base44 = context.getBase44();
    const service = base44.asServiceRole;
    const userId = context.user.id;

    const commerce = await import("@/lib/commerce/ledger.server");
    const settings = await commerce.readSettings(service);
    const account = await commerce.accountFor(service, userId, {
      email: context.user.email,
      currency: settings.currency,
    });
    const state = accountState(account);

    const [projects, media, renders, unread] = await Promise.all([
      base44.entities.Project.count({ created_by_id: userId }),
      base44.entities.MediaAsset.count({ created_by_id: userId }),
      base44.entities.RenderJob.count({ created_by_id: userId, kind: "final_render", status: "completed" }),
      service.entities.CustomerNotification.count({ user_id: userId, status: "unread" }),
    ]);

    return {
      profile: publicProfile(context.user),
      owner: isOwner(context.user),
      wallet: {
        balance: state.balance,
        reserved: state.reserved,
        available: state.available,
        lifetime_purchased: Number(account?.lifetime_purchased ?? 0),
        lifetime_spent: Number(account?.lifetime_spent ?? 0),
        currency: settings.currency ?? "EUR",
        creditsPerVideo: settings.tokens_per_video ?? 1,
        enforce: settings.enforce_token_balance === true,
      },
      counts: { projects, media, renders, unread },
    };
  });

// Everything this customer holds, as one JSON document. The financial rows are included because they
// are the customer's own record of what was bought and spent.
export const exportMyData = createServerFn({ method: "GET" })
  .middleware([requireUser])
  .handler(async ({ context }) => {
    const base44 = context.getBase44();
    const service = base44.asServiceRole;
    const userId = context.user.id;

    const commerce = await import("@/lib/commerce/ledger.server");
    const settings = await commerce.readSettings(service);
    const account = await commerce.accountFor(service, userId, {
      email: context.user.email,
      currency: settings.currency,
    });
    const state = accountState(account);

    const projects = asItems(
      await base44.entities.Project.filter({ created_by_id: userId }, { sort: "-created_date", limit: 200 }),
    );
    const projectIds = projects.map((project) => project.id);
    const scoped = projectIds.length ? { project_id: { $in: projectIds } } : null;

    const [mediaPage, proposalPage, revisionPage, notificationPage, transactions, orders] =
      await Promise.all([
        base44.entities.MediaAsset.filter(
          { created_by_id: userId },
          { sort: "-created_date", limit: OWN_ROWS },
        ),
        scoped
          ? service.entities.EditProposal.filter(scoped, { sort: "-created_date", limit: 200 })
          : Promise.resolve({ items: [] }),
        scoped
          ? service.entities.RevisionRequest.filter(scoped, { sort: "-created_date", limit: 200 })
          : Promise.resolve({ items: [] }),
        service.entities.CustomerNotification.filter(
          { user_id: userId },
          { sort: "-created_date", limit: 200 },
        ),
        commerce.listTransactions(service, userId, OWN_ROWS),
        commerce.listOrders(service, userId, 200),
      ]);

    return buildAccountExport({
      user: context.user,
      credits: state,
      projects,
      media: asItems(mediaPage),
      proposals: asItems(proposalPage),
      revisions: asItems(revisionPage),
      notifications: asItems(notificationPage),
      transactions,
      orders,
    });
  });

// Closing the account: footage, projects and notifications are erased and the account record is
// closed. Credits and paid orders stay as the accounting record, readable only by the owner.
export const closeMyAccount = createServerFn({ method: "POST" })
  .middleware([requireUser])
  .validator(z.object({ confirmation: z.string().max(40) }))
  .handler(async ({ data, context }) => {
    if (!confirmsClosure(data.confirmation)) {
      throw new Error(`Type ${CLOSURE_CONFIRMATION} to confirm closing this account.`);
    }
    const base44 = context.getBase44();
    const service = base44.asServiceRole;
    const userId = context.user.id;

    const [projects, jobs] = await Promise.all([
      base44.entities.Project.filter({ created_by_id: userId }, { limit: 200 }).then(asItems),
      base44.entities.RenderJob.filter({ created_by_id: userId }, { limit: 200 }).then(asItems),
    ]);
    if (closureBlockers({ jobs }).length) {
      throw new Error("A job is still running. Wait for it to finish, then close the account.");
    }

    const media = asItems(
      await base44.entities.MediaAsset.filter({ created_by_id: userId }, { limit: OWN_ROWS }),
    );
    const { deleteStoredObjects } = await import("@/lib/storage/service.server");
    const uris = [
      ...media.map((asset) => asset.file_uri),
      ...projects.map((project) => project.preview_uri),
    ].filter(Boolean);
    await deleteStoredObjects(uris).catch(() => ({ deleted: 0 }));

    const projectIds = projects.map((project) => project.id);
    if (projectIds.length) {
      const scope = { project_id: { $in: projectIds } };
      await Promise.all([
        service.entities.MediaAsset.deleteMany(scope),
        service.entities.ProjectVersion.deleteMany(scope),
        service.entities.EditProposal.deleteMany(scope),
        service.entities.RevisionRequest.deleteMany(scope),
        service.entities.RenderJob.deleteMany(scope),
      ]);
    }
    await service.entities.Project.deleteMany({ created_by_id: userId });
    await service.entities.CustomerNotification.deleteMany({ user_id: userId });

    const requestedAt = new Date().toISOString();
    await base44.auth.updateMe({
      account_closed: true,
      deletion_requested_at: requestedAt,
      deletion_note: "Closed by the customer from the account page.",
    });

    const commerce = await import("@/lib/commerce/ledger.server");
    await commerce.audit(service, {
      actor_email: context.user.email,
      actor_id: userId,
      action: "account.close",
      target_type: "User",
      target_id: userId,
      summary: `Account closed by the customer: ${projects.length} project(s) and ${media.length} file(s) erased.`,
      result: "ok",
      details: { projects: projects.length, media: media.length, erased_objects: uris.length },
    });

    return { closed: true, projects: projects.length, media: media.length };
  });