// The customer directory's search and pagination, kept pure so both can be tested without a database.
//
// The directory is built from one bounded window of records (the newest accounts), and this module
// says exactly how that window is filtered and sliced. A row only ever carries fields an owner is
// meant to see; footage is never part of it.

export const CUSTOMER_PAGE_SIZE = 15;
export const CUSTOMER_WINDOW = 500;

const text = (value, max = 240) => String(value ?? "").slice(0, max);

export function customerStatus(user = {}) {
  if (user?.account_closed === true) return "closed";
  if (user?.suspended === true) return "suspended";
  return "active";
}

export function customerRow({ user, projects = 0, jobs = 0, failed = 0, wallet = {}, lastActivity = null } = {}) {
  return {
    id: text(user?.id, 80),
    email: text(user?.email, 240),
    full_name: text(user?.full_name, 160),
    language: user?.language === "ru" ? "ru" : "en",
    role: user?.role ?? "user",
    status: customerStatus(user),
    registered: user?.created_date ?? null,
    projects,
    jobs,
    failed_jobs: failed,
    balance: Number(wallet?.balance ?? 0),
    reserved: Number(wallet?.reserved ?? 0),
    spent: Number(wallet?.lifetime_spent ?? 0),
    last_activity: lastActivity ?? user?.updated_date ?? user?.created_date ?? null,
  };
}

export function filterCustomers(rows = [], query = "") {
  const needle = String(query ?? "").trim().toLowerCase();
  if (!needle) return Array.isArray(rows) ? rows : [];
  return (Array.isArray(rows) ? rows : []).filter((row) =>
    [row?.email, row?.full_name, String(row?.id ?? "").slice(0, 8)]
      .join(" ")
      .toLowerCase()
      .includes(needle),
  );
}

export function paginateCustomers(rows = [], page = 1, size = CUSTOMER_PAGE_SIZE) {
  const list = Array.isArray(rows) ? rows : [];
  const perPage = Math.max(1, Math.min(100, Number(size) || CUSTOMER_PAGE_SIZE));
  const pages = Math.max(1, Math.ceil(list.length / perPage));
  const current = Math.min(Math.max(1, Number(page) || 1), pages);
  return {
    rows: list.slice((current - 1) * perPage, current * perPage),
    page: current,
    pages,
    total: list.length,
  };
}

// The most recent moment this customer did something, from their own records only.
export function latestActivity(dates = []) {
  const stamps = (Array.isArray(dates) ? dates : [])
    .map((value) => new Date(value).getTime())
    .filter((value) => Number.isFinite(value));
  if (!stamps.length) return null;
  return new Date(Math.max(...stamps)).toISOString();
}