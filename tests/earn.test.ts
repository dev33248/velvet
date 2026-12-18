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
