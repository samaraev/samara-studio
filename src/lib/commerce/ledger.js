// The token ledger rules. Pure, so the arithmetic that decides a customer's balance can be tested
// without a database. The ledger is authoritative: a balance only ever moves through a transaction.

export const CREDIT_KINDS = [
  "purchase",
  "refund",
  "admin_credit",
  "promo_bonus",
  "referral_reward",
  "signup_bonus",
];

export const DEBIT_KINDS = ["spend", "admin_debit"];

// A hold changes only the reserved amount, never the balance, so it is deliberately kept out of the
// balance arithmetic below. Adjustment is signed and handled by planAdjustment in credits.js.
export const HOLD_KINDS = ["reserve", "release"];

export const TRANSACTION_KINDS = [...CREDIT_KINDS, ...DEBIT_KINDS];

export const ALL_KINDS = [...TRANSACTION_KINDS, ...HOLD_KINDS, "adjustment"];

export function isCredit(kind) {
  return CREDIT_KINDS.includes(kind);
}

export function isDebit(kind) {
  return DEBIT_KINDS.includes(kind);
}

export function isValidKind(kind) {
  return TRANSACTION_KINDS.includes(kind);
}

// The sign is a property of the kind, never of the number the caller sent, so a spend can never
// silently credit an account.
export function signedTokens(kind, tokens) {
  const magnitude = Math.abs(Math.trunc(Number(tokens) || 0));
  return isCredit(kind) ? magnitude : -magnitude;
}

export function balanceAfter(balance, kind, tokens) {
  const current = Number(balance ?? 0);
  if (!isValidKind(kind)) return { ok: false, reason: "invalid_kind", balance: current };
  const magnitude = Math.abs(Math.trunc(Number(tokens) || 0));
  if (!magnitude) return { ok: false, reason: "invalid_tokens", balance: current };

  const next = current + signedTokens(kind, magnitude);
  if (next < 0) return { ok: false, reason: "insufficient_tokens", balance: current };
  return { ok: true, balance: next, delta: signedTokens(kind, magnitude) };
}

export function canAfford(balance, tokens) {
  return Number(balance ?? 0) >= Math.max(0, Math.trunc(Number(tokens) || 0));
}

export function idempotencyKey(...parts) {
  return parts
    .filter((part) => part !== null && part !== undefined && part !== "")
    .join(":")
    .slice(0, 160);
}

// Totals for a report. Reversed transactions are ignored, exactly as they are in the balance.
export function summarizeLedger(transactions = []) {
  let credited = 0;
  let debited = 0;
  for (const tx of transactions) {
    if (tx?.status === "reversed") continue;
    const tokens = Number(tx?.tokens ?? 0);
    if (tokens > 0) credited += tokens;
    else debited += Math.abs(tokens);
  }
  return { credited, debited, net: credited - debited };
}