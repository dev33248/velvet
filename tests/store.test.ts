import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { account, balance, bill, claim, createMachine, credit, limits, lock, markClosed, markFailed, markRunning, migrate, release, setAkash, startingMachines, stop, toMicro, unclosedMachines, unlock, type Sql } from "../lib/store";

// A real Postgres engine running in memory, so the SQL itself is tested.
async function fresh(): Promise<Sql> {
  const db = new PGlite();
  const sql: Sql = async (text, params = []) => (await db.query(text, params as unknown[])).rows as Record<string, unknown>[];
  await migrate(sql);
  return sql;
}

const A = "0xAbC0000000000000000000000000000000000001";
const t0 = new Date("2026-12-03T12:00:00Z");
const after = (seconds: number) => new Date(t0.getTime() + seconds * 1000);
// $3.60 an hour is exactly a tenth of a cent a second.
const machine = { wallet: A, gpuModel: "a100", gpuName: "A100", count: 1, setup: "jupyter", rateMicroPerHour: toMicro(3.6) };

test("a top-up is credited once, however many times it is sent", async () => {
  const sql = await fresh();
  assert.deepEqual(await credit(sql, A, toMicro(5), "topup", "0xtx1"), { applied: true, balance: 5_000_000 });
  assert.deepEqual(await credit(sql, A.toLowerCase(), toMicro(5), "topup", "0xtx1"), { applied: false, balance: 5_000_000 });
  assert.equal((await credit(sql, A, toMicro(1), "topup", "0xtx2")).balance, 6_000_000);
});

test("a machine is charged by the second, and each second only once", async () => {
  const sql = await fresh();
  await credit(sql, A, toMicro(5), "topup", "0xtx1");
  const m = await createMachine(sql, machine);
  assert.equal((await bill(sql, m.id, after(60))).charged, 0, "nothing is charged before it is running");
  await markRunning(sql, m.id, t0);
  assert.equal((await bill(sql, m.id, after(100))).charged, 100_000);
  assert.equal((await bill(sql, m.id, after(100))).charged, 0, "billing the same moment twice charges nothing more");
  assert.equal((await bill(sql, m.id, after(101))).charged, 1_000);
  assert.equal(await balance(sql, A), 5_000_000 - 101_000);
});

test("two bills at the same instant never double charge", async () => {
  const sql = await fresh();
  await credit(sql, A, toMicro(5), "topup", "0xtx1");
  const m = await createMachine(sql, machine);
  await markRunning(sql, m.id, t0);
  const both = await Promise.all([bill(sql, m.id, after(50)), bill(sql, m.id, after(50))]);
  assert.equal(both[0].charged + both[1].charged, 50_000);
  assert.equal(await balance(sql, A), 4_950_000);
});

test("a balance never goes below zero and running out is reported", async () => {
  const sql = await fresh();
  await credit(sql, A, toMicro(0.05), "topup", "0xtx1");
  const m = await createMachine(sql, machine);
  await markRunning(sql, m.id, t0);
  const r = await bill(sql, m.id, after(100));
  assert.equal(r.due, 100_000);
  assert.equal(r.charged, 50_000);
  assert.equal(r.balance, 0);
  assert.equal(r.exhausted, true);
});

test("stopping settles up to that second and ends the charges", async () => {
  const sql = await fresh();
  await credit(sql, A, toMicro(5), "topup", "0xtx1");
  const m = await createMachine(sql, machine);
  await markRunning(sql, m.id, t0);
  assert.equal(await stop(sql, m.id, after(30), "0x0000000000000000000000000000000000000002"), null, "only the owner can stop it");
  const stopped = await stop(sql, m.id, after(30), A);
  assert.equal(stopped?.status, "stopped");
  assert.equal((await bill(sql, m.id, after(600))).charged, 0);
  const acct = await account(sql, A);
  assert.equal(acct.balanceMicro, 5_000_000 - 30_000);
  assert.equal(Number(acct.machines[0].spent_micro), 30_000);
});

test("limits count live machines and recent starts", async () => {
  const sql = await fresh();
  await createMachine(sql, machine);
  const second = await createMachine(sql, machine);
  await stop(sql, second.id, t0, A);
  const l = await limits(sql, A, new Date(Date.now() - 3600_000));
  assert.equal(l.live, 1);
  assert.equal(l.recent, 2);
});

test("a machine can only be held by one request at a time", async () => {
  const sql = await fresh();
  const m = await createMachine(sql, { wallet: "0xAA", gpuModel: "t4", gpuName: "T4", count: 1, setup: "jupyter", rateMicroPerHour: 1_000_000 });
  const t = new Date("2026-01-01T00:00:00Z");
  assert.ok(await claim(sql, m.id, t, 50));
  assert.equal(await claim(sql, m.id, new Date(t.getTime() + 10_000), 50), null);
  assert.ok(await claim(sql, m.id, new Date(t.getTime() + 51_000), 50), "the hold runs out by itself");
  await release(sql, m.id);
  assert.ok(await claim(sql, m.id, new Date(t.getTime() + 52_000), 50));
});

test("the shared lock lets one holder in, then frees up", async () => {
  const sql = await fresh();
  const t = new Date("2026-01-01T00:00:00Z");
  assert.equal(await lock(sql, "akash", t, 45), true);
  assert.equal(await lock(sql, "akash", new Date(t.getTime() + 5_000), 45), false);
  await unlock(sql, "akash");
  assert.equal(await lock(sql, "akash", new Date(t.getTime() + 6_000), 45), true);
  assert.equal(await lock(sql, "akash", new Date(t.getTime() + 60_000), 45), true, "an old lock runs out");
});

test("a failed start keeps its note and what Akash knows", async () => {
  const sql = await fresh();
  const m = await createMachine(sql, { wallet: "0xAA", gpuModel: "t4", gpuName: "T4", count: 1, setup: "jupyter", rateMicroPerHour: 1_000_000 });
  await setAkash(sql, m.id, { dseq: "123", stage: "deployed" }, "Order placed.");
  assert.equal((await startingMachines(sql)).length, 1);
  await markFailed(sql, m.id, new Date(), "It didn't come up.");
  const [left] = await unclosedMachines(sql);
  assert.equal(left.akash_dseq, "123");
  assert.equal(left.note, "It didn't come up.");
  await markClosed(sql, m.id);
  assert.equal((await unclosedMachines(sql)).length, 0);
});
