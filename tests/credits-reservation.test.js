import test from "node:test";
import assert from "node:assert/strict";
import {
  accountState,
  chargedCredits,
  holdKey,
  netHeld,
  planAdjustment,
  planHold,
  planRefund,
  planRelease,
  planSettle,
  refundedCredits,
  releaseKey,
  refundKey,
  settleKey,
  toCredits,
} from "../src/lib/commerce/credits.js";

test("available credits are the balance minus what is held", () => {
  assert.deepEqual(accountState({ balance: 10, reserved: 3 }), {
    balance: 10,
    reserved: 3,
    available: 7,
    spent: 0,
    refunded: 0,
  });
});

test("negative or non numeric values are treated as zero", () => {
  assert.equal(toCredits(-5), 0);
  assert.equal(toCredits("7"), 7);
  assert.equal(toCredits(undefined), 0);
  assert.equal(toCredits(Number.NaN), 0);
});

test("a hold reserves credits without touching the balance", () => {
  const planned = planHold({ balance: 10, reserved: 1 }, 3);
  assert.equal(planned.ok, true);
  assert.equal(planned.balance, 10);
  assert.equal(planned.reserved, 4);
  assert.equal(planned.available, 6);
});

test("a hold is refused when the available credits are short", () => {
  const planned = planHold({ balance: 10, reserved: 8 }, 3);
  assert.equal(planned.ok, false);
  assert.equal(planned.reason, "insufficient_credits");
  assert.equal(planned.shortfall, 1);
  assert.equal(planned.balance, 10);
  assert.equal(planned.reserved, 8);
});

test("settlement is the only moment the balance falls", () => {
  const planned = planSettle({ balance: 10, reserved: 3 }, 3);
  assert.equal(planned.ok, true);
  assert.equal(planned.balance, 7);
  assert.equal(planned.reserved, 0);
  assert.equal(planned.available, 7);
  assert.equal(planned.spent, 3);
});

test("settlement leaves available credits unchanged", () => {
  const before = accountState({ balance: 10, reserved: 3 });
  const after = planSettle({ balance: 10, reserved: 3 }, 3);
  assert.equal(before.available, 7);
  assert.equal(after.available, 7);
});

test("settling without a hold is refused", () => {
  assert.equal(planSettle({ balance: 10, reserved: 0 }, 3).reason, "no_hold");
});

test("release returns the hold and never changes the balance", () => {
  const planned = planRelease({ balance: 10, reserved: 3 }, 3);
  assert.equal(planned.ok, true);
  assert.equal(planned.balance, 10);
  assert.equal(planned.reserved, 0);
  assert.equal(planned.available, 10);
});

test("releasing more than is held is refused", () => {
  assert.equal(planRelease({ balance: 10, reserved: 1 }, 3).reason, "no_hold");
});

test("a refund raises the balance and counts as refunded", () => {
  const planned = planRefund({ balance: 4, reserved: 0, lifetime_refunded: 1 }, 2);
  assert.equal(planned.ok, true);
  assert.equal(planned.balance, 6);
  assert.equal(planned.refunded, 3);
});

test("an operator debit cannot make the balance negative by default", () => {
  const refused = planAdjustment({ balance: 2 }, -5);
  assert.equal(refused.ok, false);
  assert.equal(refused.reason, "insufficient_credits");
});

test("a negative balance is only possible when the policy allows it", () => {
  const allowed = planAdjustment({ balance: 2, reserved: 0 }, -5, { allowNegative: true });
  assert.equal(allowed.ok, true);
  assert.equal(allowed.balance, -3);
  assert.equal(allowed.available, 0);
});

test("an operator debit is refused while credits are held", () => {
  const refused = planAdjustment({ balance: 2, reserved: 2 }, -5, { allowNegative: true });
  assert.equal(refused.ok, false);
  assert.equal(refused.reason, "reserved_credits");
});

test("net held credits follow the job's own ledger rows", () => {
  assert.equal(netHeld([{ kind: "reserve", reserved_delta: 3 }]), 3);
  assert.equal(
    netHeld([
      { kind: "reserve", reserved_delta: 3 },
      { kind: "release", reserved_delta: -3 },
    ]),
    0,
  );
  assert.equal(
    netHeld([
      { kind: "reserve", reserved_delta: 3 },
      { kind: "spend", reserved_delta: -3, tokens: -3 },
    ]),
    0,
  );
});

test("charged and refunded credits are summed from the ledger", () => {
  const rows = [
    { kind: "spend", tokens: -3 },
    { kind: "spend", tokens: -2 },
    { kind: "refund", tokens: 2 },
  ];
  assert.equal(chargedCredits(rows), 5);
  assert.equal(refundedCredits(rows), 2);
});

test("ledger keys are stable per job, so a retry cannot double post", () => {
  assert.equal(holdKey("job1"), "hold:job:job1");
  assert.equal(settleKey("job1"), "settle:job:job1");
  assert.equal(releaseKey("job1"), "release:job:job1");
  assert.equal(refundKey("job1"), "refund:job:job1");
});