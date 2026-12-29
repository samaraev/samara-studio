// Attempt-number arbitration: what happens when two reports race for the same slot.
//
// The entity layer has no unique constraint and no transaction, so two simultaneous creates for the
// same (job, attempt_number) can both succeed. This module makes the outcome deterministic after the
// fact instead of hoping it never happens: every request re-reads the slot and applies the same
// ordering, so exactly one record keeps `accepted` and every other contender is marked rejected and
// may never settle a charge.
//
// Ordering is total and identical for every observer:
//   1. the earliest received_at wins (the first write the database serialised),
//   2. then the lexicographically smallest attempt_id (identical clock ties),
//   3. then the smallest record id, so two records can never be "both first".
//
// This is a fail-safe, not a lock: it closes the billing outcome (only one accepted attempt can
// reach settlement) and the retry chain (a rejected record never occupies a number), but a losing
// writer still creates a row it must then mark rejected. The residual cost of that is one rejected
// record, never a second charge.

function timeOf(value) {
  const parsed = value ? new Date(value).getTime() : NaN;
  return Number.isFinite(parsed) ? parsed : 0;
}

export function slotOrder(a, b) {
  const at = timeOf(a?.received_at);
  const bt = timeOf(b?.received_at);
  if (at !== bt) return at - bt;

  const aid = String(a?.attempt_id ?? "");
  const bid = String(b?.attempt_id ?? "");
  if (aid !== bid) return aid < bid ? -1 : 1;

  const ar = String(a?.id ?? "");
  const br = String(b?.id ?? "");
  if (ar === br) return 0;
  return ar < br ? -1 : 1;
}

// `candidates` are every non-rejected record holding the same number; `mineId` is the row this
// request just wrote.
export function arbitrateAttemptSlot({ candidates = [], mineId = "" } = {}) {
  const ordered = [...candidates].sort(slotOrder);
  const winner = ordered[0] ?? null;
  return {
    winner,
    won: Boolean(winner) && winner.id === mineId,
    losers: ordered.slice(1),
    contenders: ordered.length,
  };
}