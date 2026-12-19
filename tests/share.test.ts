import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createMachine, markRunning, migrate, sharedMachine, shareMachine, stop, toMicro, unshareMachine, type Sql } from "../lib/store";
import { HOLDER_MIN, holderRate, isHolderBalance } from "../lib/holder";

async function fresh(): Promise<Sql> {
  const db = new PGlite();
  const sql: Sql = async (text, params = []) => (await db.query(text, params as unknown[])).rows as Record<string, unknown>[];
  await migrate(sql);
  return sql;
}
const A = "0xAbC0000000000000000000000000000000000001";
const B = "0xAbC0000000000000000000000000000000000002";
const base = { wallet: A, gpuModel: "rtx3090", gpuName: "RTX 3090", count: 1, setup: "desktop", rateMicroPerHour: toMicro(0.22) };

async function running(sql: Sql) {
  const m = await createMachine(sql, base);
  await markRunning(sql, m.id, new Date(), "http://host.example:3000", "1", "Sign in as velvet with the password s3cret");
  return m.id as string;
}

test("a share link opens the machine until its time is up", async () => {
  const sql = await fresh();
  const id = await running(sql);
  const s = await shareMachine(sql, id, A, "abcde12345", 3600);
  assert.ok(s && s.until, "a timed link has an end");
  const seen = await sharedMachine(sql, "abcde12345");
  assert.equal(seen?.url, "http://host.example:3000");
  assert.equal(seen?.access, null, "the sign-in stays hidden unless the owner chose to show it");
  await sql(`UPDATE machines SET share_until = now() - interval '1 second' WHERE id = $1`, [id]);
  assert.equal(await sharedMachine(sql, "abcde12345"), null, "an expired link opens nothing");
});

test("only the owner can share, and the sign-in is shown only when asked", async () => {
  const sql = await fresh();
  const id = await running(sql);
  assert.equal(await shareMachine(sql, id, B, "zzzzz00000"), null);
  await shareMachine(sql, id, A, "abcde12345", null, true);
  const seen = await sharedMachine(sql, "abcde12345");
  assert.equal(seen?.until, null, "no time picked means until it stops");
  assert.match(seen?.access ?? "", /s3cret/);
});

test("stopping sharing ends the link at once, and a new share gets a new link", async () => {
  const sql = await fresh();
  const id = await running(sql);
  await shareMachine(sql, id, A, "abcde12345");
  assert.equal(await unshareMachine(sql, id, B), false, "someone else can't end it");
  assert.equal(await unshareMachine(sql, id, A), true);
  assert.equal(await sharedMachine(sql, "abcde12345"), null);
  const again = await shareMachine(sql, id, A, "fghij67890");
  assert.equal(again?.code, "fghij67890");
});

test("a stopped machine's link opens nothing", async () => {
  const sql = await fresh();
  const id = await running(sql);
  await shareMachine(sql, id, A, "abcde12345");
  await stop(sql, id, new Date(), A);
  assert.equal(await sharedMachine(sql, "abcde12345"), null);
});

test("a machine keeps the order it started with and whether it had the holder price", async () => {
  const sql = await fresh();
  const spec = { model: "rtx3090", memoryGb: 24, count: 1, setup: "jupyter", capMinutes: 120, capUsd: null, idleMinutes: 30, region: "eu" };
  const m = await createMachine(sql, { ...base, orderSpec: spec, holder: true });
  const [row] = await sql(`SELECT order_spec, holder FROM machines WHERE id = $1`, [m.id]);
  assert.deepEqual(row.order_spec, spec);
  assert.equal(row.holder, true);
  const plain = await createMachine(sql, base);
  const [p] = await sql(`SELECT order_spec, holder FROM machines WHERE id = $1`, [plain.id]);
  assert.equal(p.order_spec, null);
  assert.equal(p.holder, false);
});

test("holders pay exactly 20% less, and only at a million $VVET or more", () => {
  assert.equal(holderRate(0.17), 0.136);
  assert.equal(holderRate(1.25), 1);
  assert.equal(holderRate(0.22 * 3), 0.528);
  assert.equal(isHolderBalance(HOLDER_MIN), true);
  assert.equal(isHolderBalance(HOLDER_MIN - 1), false);
  assert.equal(isHolderBalance(null), false, "an unreadable balance never gets the discount");
});
