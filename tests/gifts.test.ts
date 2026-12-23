import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { balance, credit, migrate, toMicro, type Sql } from "../lib/store";
import { cleanNote, giftsFor, sendGift } from "../lib/gifts";

async function fresh(): Promise<Sql> {
  const db = new PGlite();
  const sql: Sql = async (text, params = []) => (await db.query(text, params as unknown[])).rows as Record<string, unknown>[];
  await migrate(sql);
  await migrate(sql); // the ledger change runs safely twice
  return sql;
}
const A = "0xAbC0000000000000000000000000000000000001";
const B = "0xAbC0000000000000000000000000000000000002";

test("a gift moves credit from one wallet to another", async () => {
  const sql = await fresh();
  await credit(sql, A, toMicro(10), "topup", "tx1");
  const g = await sendGift(sql, A, B, toMicro(4), "for the render");
  assert.ok(g);
  assert.equal(g!.balanceUsd, 6);
  assert.equal(await balance(sql, A), toMicro(6));
  assert.equal(await balance(sql, B), toMicro(4), "a wallet that never signed in still gets it");
  const [mine] = await giftsFor(sql, A), [theirs] = await giftsFor(sql, B);
  assert.equal(mine.sent, true);
  assert.equal(theirs.sent, false);
  assert.equal(theirs.note, "for the render");
  const sum = await sql(`SELECT sum(delta_micro)::bigint AS s FROM ledger WHERE kind = 'gift'`);
  assert.equal(Number(sum[0].s), 0, "both sides are in the ledger and cancel out");
});

test("you can't send more than you have", async () => {
  const sql = await fresh();
  await credit(sql, A, toMicro(2), "topup", "tx1");
  assert.equal(await sendGift(sql, A, B, toMicro(3), ""), null);
  assert.equal(await balance(sql, A), toMicro(2));
  assert.equal(await balance(sql, B), 0);
  assert.equal((await giftsFor(sql, A)).length, 0);
});

test("notes are short plain text", () => {
  assert.equal(cleanNote("  hi <b>there</b>\n\nfriend "), "hi b there /b friend");
  assert.equal(cleanNote("x".repeat(200)).length, 80);
  assert.equal(cleanNote(42), "");
});
