import test from "node:test";
import assert from "node:assert/strict";
import {
  balanceAfter,
  canAfford,
  idempotencyKey,
  isCredit,
  isDebit,
  signedTokens,
  summarizeLedger,
} from "../src/lib/commerce/ledger.js";

test("the sign comes from the kind, not from the number", () => {
  assert.equal(signedTokens("purchase", 5), 5);
  assert.equal(signedTokens("spend", 5), -5);
  assert.equal(signedTokens("spend", -5), -5);
  assert.equal(signedTokens("referral_reward", -5), 5);
});

test("credits and debits are classified correctly", () => {
  assert.equal(isCredit("purchase"), true);
  assert.equal(isCredit("spend"), false);
  assert.equal(isDebit("spend"), true);
  assert.equal(isDebit("refund"), false);
});

test("a credit raises the balance", () => {
  const result = balanceAfter(0, "purchase", 10);
  assert.deepEqual(result, { ok: true, balance: 10, delta: 10 });
});

test("a spend lowers the balance", () => {
  const result = balanceAfter(10, "spend", 3);
  assert.equal(result.ok, true);
  assert.equal(result.balance, 7);
});

test("a spend cannot take the balance below zero", () => {
  const result = balanceAfter(2, "spend", 3);
  assert.deepEqual(result, { ok: false, reason: "insufficient_tokens", balance: 2 });
});

test("spending the whole balance is allowed", () => {
  assert.equal(balanceAfter(3, "spend", 3).balance, 0);
});

test("zero tokens and unknown kinds are refused", () => {
  assert.equal(balanceAfter(10, "spend", 0).reason, "invalid_tokens");
  assert.equal(balanceAfter(10, "gift", 5).reason, "invalid_kind");
});

test("affordability is a comparison, never a write", () => {
  assert.equal(canAfford(3, 3), true);
  assert.equal(canAfford(2, 3), false);
  assert.equal(canAfford(0, 0), true);
});

test("an idempotency key is stable for the same operation", () => {
  assert.equal(idempotencyKey("spend", "job", "abc"), "spend:job:abc");
  assert.equal(idempotencyKey("spend", null, "abc"), "spend:abc");
  assert.equal(idempotencyKey("x".repeat(400)).length, 160);
});

test("ledger totals ignore reversed transactions", () => {
  const summary = summarizeLedger([
    { tokens: 10, status: "posted" },
    { tokens: -3, status: "posted" },
    { tokens: 100, status: "reversed" },
  ]);
  assert.deepEqual(summary, { credited: 10, debited: 3, net: 7 });
});