// The customer's own data export, shaped in one pure function so the server function stays a thin
// read and the shape can be tested without a database.
//
// Only whitelisted fields are copied. A record gaining a new internal field never leaks into an
// export by accident, and nothing here reads a secret, a token or another customer's row.

export const EXPORT_FORMAT = "samara.account.export";
export const EXPORT_VERSION = 1;

export const EXPORT_LIMITS = {
  projects: 200,
  media: 500,
  proposals: 200,
  revisions: 200,
  notifications: 200,
  transactions: 500,
  orders: 200,
};

const text = (value, max = 400) => String(value ?? "").slice(0, max);
const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const rows = (list, limit) => (Array.isArray(list) ? list.slice(0, limit) : []);

export function buildAccountExport({
  user,
  credits,
  projects = [],
  media = [],
  proposals = [],
  revisions = [],
  notifications = [],
  transactions = [],
  orders = [],
  exportedAt = new Date().toISOString(),
} = {}) {
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exported_at: exportedAt,
    account: {
      id: text(user?.id, 80),
      email: text(user?.email, 240),
      full_name: text(user?.full_name, 160),
      language: text(user?.language ?? "en", 8),
      member_since: text(user?.created_date, 40),
    },
    credits: {
      balance: num(credits?.balance),
      reserved: num(credits?.reserved),
      available: num(credits?.available),
      lifetime_purchased: num(credits?.lifetime_purchased),
      lifetime_spent: num(credits?.lifetime_spent),
      currency: text(credits?.currency ?? "EUR", 8),
    },
    projects: rows(projects, EXPORT_LIMITS.projects).map((project) => ({
      id: text(project?.id, 80),
      name: text(project?.name, 200),
      mode: text(project?.mode, 20),
      status: text(project?.status, 20),
      aspect_ratio: text(project?.aspect_ratio, 10),
      language: text(project?.language, 8),
      duration_seconds: num(project?.duration_seconds),
      settings_version: num(project?.settings_version),
      created_date: text(project?.created_date, 40),
      updated_date: text(project?.updated_date, 40),
      last_saved_at: text(project?.last_saved_at, 40),
    })),
    media: rows(media, EXPORT_LIMITS.media).map((asset) => ({
      id: text(asset?.id, 80),
      project_id: text(asset?.project_id, 80),
      name: text(asset?.name, 240),
      kind: text(asset?.kind, 20),
      mime_type: text(asset?.mime_type, 120),
      size_bytes: num(asset?.size_bytes),
      duration_seconds: num(asset?.duration_seconds),
      file_uri: text(asset?.file_uri, 600),
      created_date: text(asset?.created_date, 40),
    })),
    proposals: rows(proposals, EXPORT_LIMITS.proposals).map((proposal) => ({
      id: text(proposal?.id, 80),
      project_id: text(proposal?.project_id, 80),
      version: num(proposal?.version),
      status: text(proposal?.status, 24),
      source: text(proposal?.source, 24),
      simulated: proposal?.simulated === true,
      approved_at: text(proposal?.approved_at, 40),
      created_date: text(proposal?.created_date, 40),
    })),
    revisions: rows(revisions, EXPORT_LIMITS.revisions).map((revision) => ({
      id: text(revision?.id, 80),
      project_id: text(revision?.project_id, 80),
      proposal_version: num(revision?.proposal_version),
      kind: text(revision?.kind, 24),
      text: text(revision?.text, 2000),
      status: text(revision?.status, 24),
      created_date: text(revision?.created_date, 40),
    })),
    notifications: rows(notifications, EXPORT_LIMITS.notifications).map((item) => ({
      kind: text(item?.kind, 40),
      title: text(item?.title, 240),
      body: text(item?.body, 2000),
      project_name: text(item?.project_name, 200),
      link: text(item?.link, 240),
      status: text(item?.status, 20),
      created_date: text(item?.created_date, 40),
    })),
    transactions: rows(transactions, EXPORT_LIMITS.transactions).map((entry) => ({
      kind: text(entry?.kind, 40),
      tokens: num(entry?.tokens),
      balance_after: num(entry?.balance_after),
      reserved_after: num(entry?.reserved_after),
      ref_type: text(entry?.ref_type, 40),
      note: text(entry?.note, 400),
      created_date: text(entry?.created_date, 40),
    })),
    orders: rows(orders, EXPORT_LIMITS.orders).map((order) => ({
      plan_code: text(order?.plan_code, 60),
      plan_name: text(order?.plan_name, 160),
      tokens: num(order?.tokens),
      total_cents: num(order?.total_cents),
      currency: text(order?.currency, 8),
      status: text(order?.status, 20),
      provider: text(order?.provider, 40),
      created_date: text(order?.created_date, 40),
    })),
  };
}