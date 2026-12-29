// Support case rules, kept pure so visibility and filtering can be tested without a database.
//
// Internal notes live in their own owner-only entity (SupportNote), so a customer reading their own
// case through the SDK can never receive one. Nothing in this module may add an internal field to a
// case record.

export const CASE_STATUSES = ["open", "in_progress", "resolved", "closed"];
export const CASE_PRIORITIES = ["low", "normal", "high", "urgent"];
export const CASE_CATEGORIES = ["upload", "processing", "billing", "account", "editor", "other"];

export const OPEN_STATUSES = ["open", "in_progress"];
export const MAX_OPEN_CASES = 5;
export const CASE_PAGE_SIZE = 20;

const text = (value, max = 4000) => String(value ?? "").slice(0, max);

// A reply is the only thing both sides see. `author` is "customer" or "support".
export function normaliseReply({ author, email, body, at = new Date().toISOString() } = {}) {
  return {
    author: author === "support" ? "support" : "customer",
    email: text(email, 240),
    body: text(body, 4000),
    at: text(at, 40),
  };
}

export function appendReply(replies, reply) {
  const list = Array.isArray(replies) ? replies.slice(-99) : [];
  return [...list, normaliseReply(reply)];
}

// What a customer may receive. SupportNote rows are a separate entity and never merged here.
export function customerView(record) {
  if (!record) return null;
  return {
    id: record.id,
    subject: text(record.subject, 200),
    category: record.category ?? "other",
    message: text(record.message, 4000),
    status: record.status ?? "open",
    priority: record.priority ?? "normal",
    project_id: record.project_id ?? "",
    job_id: record.job_id ?? "",
    resolution: text(record.resolution, 2000),
    replies: Array.isArray(record.replies) ? record.replies : [],
    created_date: record.created_date ?? null,
    last_reply_at: record.last_reply_at ?? null,
    resolved_at: record.resolved_at ?? null,
  };
}

export function countOpen(cases = []) {
  return (Array.isArray(cases) ? cases : []).filter((item) => OPEN_STATUSES.includes(item?.status)).length;
}

export function canOpenAnother(cases = []) {
  return countOpen(cases) < MAX_OPEN_CASES;
}

// Owner queue filters. `query` matches subject, email or the first eight characters of the id.
export function filterCases(cases = [], { status = "all", priority = "all", query = "" } = {}) {
  const needle = String(query ?? "").trim().toLowerCase();
  return (Array.isArray(cases) ? cases : []).filter((item) => {
    if (status !== "all" && item?.status !== status) return false;
    if (priority !== "all" && item?.priority !== priority) return false;
    if (!needle) return true;
    const haystack = [item?.subject, item?.email, item?.full_name, String(item?.id ?? "").slice(0, 8)]
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle);
  });
}

export function paginate(items = [], page = 1, size = CASE_PAGE_SIZE) {
  const list = Array.isArray(items) ? items : [];
  const perPage = Math.max(1, Math.min(100, Number(size) || CASE_PAGE_SIZE));
  const pages = Math.max(1, Math.ceil(list.length / perPage));
  const current = Math.min(Math.max(1, Number(page) || 1), pages);
  return {
    items: list.slice((current - 1) * perPage, current * perPage),
    page: current,
    pages,
    total: list.length,
  };
}