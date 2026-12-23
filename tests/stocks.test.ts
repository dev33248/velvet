import { test } from "node:test";
import assert from "node:assert/strict";
import { creditMicro, STOCK_RATE, stockByToken, STOCKS, tokensFor } from "../lib/stocks";

const e8 = (usd: number) => BigInt(Math.round(usd * 1e8));

test("tokensFor buys at least the credit asked for", () => {
  for (const [usd, price] of [[1, 183.2], [5, 183.2], [25, 0.01], [100, 9999.99], [7.33, 142.17]] as const) {
    const raw = tokensFor(usd, e8(price), 8);
    const got = creditMicro(raw, e8(price), 8);
    assert.ok(got >= Math.round(usd * 1e6) - 1, `${usd} at ${price}: got ${got}`);
    assert.ok(got <= Math.round(usd * 1e6) + 10, `${usd} at ${price}: overpaid ${got}`);
  }
});

test("creditMicro applies the rate", () => {
  // One whole token at $200 is worth $198 of credit at 99%.
  assert.equal(creditMicro(10n ** 18n, e8(200), 8), Math.round(200 * STOCK_RATE * 1e6));
});

test("stockByToken matches any letter case and nothing else", () => {
  assert.equal(stockByToken(STOCKS.NVDA.token.toLowerCase()), "NVDA");
  assert.equal(stockByToken(STOCKS.AMD.token.toUpperCase().replace("0X", "0x")), "AMD");
  assert.equal(stockByToken("0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168"), null);
});

test("every stock has its own token and feed", () => {
  const all = Object.values(STOCKS);
  for (const s of all) for (const a of [s.token, s.feed]) assert.match(a, /^0x[0-9a-fA-F]{40}$/);
  assert.equal(new Set(all.map((s) => s.token.toLowerCase())).size, all.length);
  assert.equal(new Set(all.map((s) => s.feed.toLowerCase())).size, all.length);
  assert.ok(all.length >= 15);
});
