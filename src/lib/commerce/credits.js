// Credit arithmetic. Pure, so every rule about a balance, a hold, a settlement and a refund can be
// tested without a database.
//
// Model, deliberately chosen so no credit leaves a customer before the billing event:
//   balance  = credits the customer owns
//   reserved = credits held against jobs that are still running
//   available = balance - reserved
// A hold moves nothing out of the balance. Settlement is the only moment the balance falls, and it
// happens when processing has completed. Failure or cancellation releases the hold untouched.
//
// The entity fields keep their historical `tokens` names so existing records stay valid; the
// customer only ever sees the word credits.

export function toCredits(value) {
  const number = Number(value ?? 0);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.trunc(number));
}

export function accountState(account = {}) {
  const balance = toCredits(account?.balance);
  const reserved = Math.min(toCredits(account?.reserved), balance + toCredits(account?.reserved));
  return {
    balance,
    reserved,
    available: Math.max(0, balance - reserved),
    spent: toCredits(account?.lifetime_spent),
    refunded: toCredits(account?.lifetime_refunded),
  };
}

export function planHold(account = {}, credits) {
  const state = accountState(account);
  const amount = toCredits(credits);
  if (!amount) return { ok: false, reason: "invalid_credits", ...state };
  if (state.available < amount) {
    return { ok: false, reason: "insufficient_credits", ...state, shortfall: amount - state.available };
  }
  return {
    ok: true,
    reason: "ok",
    amount,
    balance: state.balance,
    reserved: state.reserved + amount,
    available: state.available - amount,
  };
}

// The billing event. Consumes the hold and takes the credits out of the balance.
export function planSettle(account = {}, credits) {
  const state = accountState(account);
  const amount = toCredits(credits);
  if (!amount) return { ok: false, reason: "invalid_credits", ...state };
  if (state.reserved < amount) return { ok: false, reason: "no_hold", ...state };
  if (state.balance < amount) return { ok: false, reason: "insufficient_credits", ...state };
  return {
    ok: true,
    reason: "ok",
    amount,
    balance: state.balance - amount,
    reserved: state.reserved - amount,
    available: state.available,
    spent: state.spent + amount,
  };
}

// Failure or cancellation: the hold goes away and the balance was never touched.
export function planRelease(account = {}, credits) {
  const state = accountState(account);
  const amount = toCredits(credits);
  if (!amount) return { ok: false, reason: "invalid_credits", ...state };
  if (state.reserved < amount) return { ok: false, reason: "no_hold", ...state };
  return {
    ok: true,
    reason: "ok",
    amount,
    balance: state.balance,
    reserved: state.reserved - amount,
    available: state.available + amount,
  };
}

export function planRefund(account = {}, credits) {
  const state = accountState(account);
  const amount = toCredits(credits);
  if (!amount) return { ok: false, reason: "invalid_credits", ...state };
  return {
    ok: true,
    reason: "ok",
    amount,
    balance: state.balance + amount,
    reserved: state.reserved,
    available: state.available + amount,
    refunded: state.refunded + amount,
  };
}

// Operator correction. A debit is refused unless the platform policy explicitly allows a negative
// balance, which is off by default and documented in docs/commercial-system.md.
export function planAdjustment(account = {}, signedCredits, { allowNegative = false } = {}) {
  const state = accountState(account);
  const delta = Math.trunc(Number(signedCredits ?? 0));
  if (!delta) return { ok: false, reason: "invalid_credits", ...state };
  const balance = state.balance + delta;
  if (balance < 0 && !allowNegative) return { ok: false, reason: "insufficient_credits", ...state };
  if (balance < 0 && state.reserved > 0) return { ok: false, reason: "reserved_credits", ...state };
  return {
    ok: true,
    reason: "ok",
    amount: Math.abs(delta),
    balance,
    reserved: state.reserved,
    available: Math.max(0, balance - state.reserved),
  };
}

// Net credits still held for a job, derived from its own ledger rows. A reserve row adds, a release
// or a settlement row subtracts, so the answer survives retries and partial writes.
export function netHeld(rows = []) {
  return rows.reduce((sum, row) => {
    const kind = row?.kind;
    // The magnitude is taken from the row, never its sign, because a release row stores a negative
    // reserved delta and a settlement row stores a negative token amount.
    const magnitude = Math.abs(Math.trunc(Number(row?.reserved_delta ?? row?.tokens ?? 0)) || 0);
    if (kind === "reserve") return sum + magnitude;
    if (kind === "release" || kind === "spend") return sum - magnitude;
    return sum;
  }, 0);
}

export function chargedCredits(rows = []) {
  return rows
    .filter((row) => row?.kind === "spend")
    .reduce((sum, row) => sum + Math.abs(Number(row?.tokens ?? 0)), 0);
}

export function refundedCredits(rows = []) {
  return rows
    .filter((row) => row?.kind === "refund")
    .reduce((sum, row) => sum + Math.abs(Number(row?.tokens ?? 0)), 0);
}

export const holdKey = (jobId) => `hold:job:${jobId}`;
export const settleKey = (jobId) => `settle:job:${jobId}`;
export const releaseKey = (jobId) => `release:job:${jobId}`;
export const refundKey = (jobId) => `refund:job:${jobId}`;