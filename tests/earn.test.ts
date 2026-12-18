import { test } from "node:test";
import assert from "node:assert/strict";
import { EARN_TIERS, monthly, yearlyRate } from "../lib/earn";

test("a week's change in share value becomes a yearly rate", () => {
  // Real readings from the Steakhouse USDG vault, seven days apart.
  const r = yearlyRate(1016140n, 1016711n, 7)!;
  assert.ok(r > 2.9 && r < 3.05, String(r));
  assert.equal(yearlyRate(0n, 5n, 7), null);
  assert.equal(yearlyRate(5n, 5n, 0), null);
  assert.equal(yearlyRate(100n, 100n, 7), 0);
  assert.ok(yearlyRate(100n, 99n, 7)! < 0, "a vault that lost value shows a negative rate");
});

test("monthly earnings and tier setup", () => {
  assert.equal(monthly(1200, 3), 3);
  assert.deepEqual(EARN_TIERS.map((t) => t.id), [0, 1]);
  assert.ok(EARN_TIERS.every((t) => /^0x[0-9a-fA-F]{40}$/.test(t.vault) && t.risk.length > 40));
});

test("the vEarn lock stays shut without the right password", async () => {
  process.env.SESSION_SECRET = "test-secret";
  delete process.env.EARN_PASSWORD;
  const g = await import("../lib/earnGate");
  assert.equal(g.rightPassword(""), false, "no password set means nobody gets in");
  assert.equal(g.earnUnlocked(""), false);
  assert.equal(g.earnUnlocked(g.earnTicket()), false);
  process.env.EARN_PASSWORD = "open sesame";
  assert.equal(g.rightPassword("open sesame"), true);
  assert.equal(g.rightPassword("open sesam"), false);
  assert.equal(g.rightPassword(""), false);
  assert.equal(g.earnUnlocked(g.earnTicket()), true);
  assert.equal(g.earnUnlocked("x".repeat(64)), false);
  assert.equal(g.earnUnlocked(undefined), false);
  const before = g.earnTicket();
  process.env.EARN_PASSWORD = "changed";
  assert.equal(g.earnUnlocked(before), false, "changing the password locks everyone out again");
});
