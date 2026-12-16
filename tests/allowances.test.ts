import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { bill, credit, createMachine, markRunning, migrate, toMicro, type Sql } from "../lib/store";
import { findKey, keyRoom, newSecret, nextReset, periodStart, tokenFor, usage } from "../lib/allowances";
import { regionOf } from "../lib/places";

process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-1234";

async function fresh(): Promise<Sql> {
  const db = new PGlite();
  const sql: Sql = async (text, params = []) => (await db.query(text, params as unknown[])).rows as Record<string, unknown>[];
  await migrate(sql);
  return sql;
}
const A = "0xabc0000000000000000000000000000000000001";

async function key(sql: Sql, o: { budget?: number; per?: string; minutes?: number | null; expires?: Date | null } = {}) {
  const { secret, tokenHash } = newSecret();
  const [a] = await sql(
    `INSERT INTO allowances (wallet, name, token_hash, budget_micro, per, max_minutes, expires_at) VALUES ($1, 'bot', $2, $3, $4, $5, $6) RETURNING *`,
    [A, tokenHash, toMicro(o.budget ?? 10), o.per ?? "once", o.minutes ?? null, o.expires?.toISOString() ?? null],
  );
  return { a, token: tokenFor(a.id as string, secret) };
}

test("a key's token finds it, and a wrong, revoked or expired one doesn't", async () => {
  const sql = await fresh();
  const { a, token } = await key(sql);
  assert.equal((await findKey(sql, token))?.id, a.id);
  assert.equal(await findKey(sql, token.slice(0, -1) + (token.endsWith("0") ? "1" : "0")), null);
  assert.equal(await findKey(sql, "vk_nope"), null);
  await sql(`UPDATE allowances SET revoked_at = now() WHERE id = $1`, [a.id]);
  assert.equal(await findKey(sql, token), null);
  const old = await key(sql, { expires: new Date(Date.now() - 1000) });
  assert.equal(await findKey(sql, old.token), null);
});

test("a key counts what its machines spent and sets aside what they still may spend", async () => {
  const sql = await fresh();
  await credit(sql, A, toMicro(50), "topup", "0xtx1");
  const { a } = await key(sql, { budget: 10 });
  // $3.60 an hour with a one-hour stop: $3.60 is set aside when it starts.
  const m = await createMachine(sql, { wallet: A, gpuModel: "a100", gpuName: "A100", count: 1, setup: "jupyter", rateMicroPerHour: toMicro(3.6), capSeconds: 3600, allowanceId: a.id as string });
  const t0 = new Date(Date.now() - 1800_000);
  await markRunning(sql, m.id, t0);
  let u = await usage(sql, a);
  assert.equal(u.spentMicro, 0);
  assert.equal(u.heldMicro, toMicro(3.6));
  assert.equal(u.leftMicro, toMicro(6.4));
  // Half an hour later, $1.80 is spent and $1.80 is still set aside.
  await bill(sql, m.id, new Date(t0.getTime() + 1800_000));
  u = await usage(sql, a);
  assert.equal(u.spentMicro, toMicro(1.8));
  assert.equal(u.heldMicro, toMicro(1.8));
  assert.equal(u.leftMicro, toMicro(6.4));
  // Machines outside the key don't count against it.
  const own = await createMachine(sql, { wallet: A, gpuModel: "a100", gpuName: "A100", count: 1, setup: "jupyter", rateMicroPerHour: toMicro(3.6) });
  await markRunning(sql, own.id, t0);
  await bill(sql, own.id, new Date(t0.getTime() + 1800_000));
  assert.equal((await usage(sql, a)).spentMicro, toMicro(1.8));
});

test("a new machine under a key can never outrun what's left", async () => {
  const sql = await fresh();
  const { a } = await key(sql, { budget: 2, minutes: 30 });
  const u = await usage(sql, a);
  // $2 at $3.60 an hour is 2,000 seconds, but the key caps machines at 30 minutes.
  assert.deepEqual(keyRoom(a, u, toMicro(3.6)), { seconds: 1800, why: "after 30 minutes, this key's limit per machine" });
  // At $8 an hour the budget runs out first, after 900 seconds.
  assert.equal(keyRoom(a, u, toMicro(8)).seconds, 900);
  const soon = await key(sql, { budget: 100, expires: new Date(Date.now() + 600_000) });
  const r = keyRoom(soon.a, await usage(sql, soon.a), toMicro(1));
  assert.ok(r.seconds <= 600 && r.seconds > 590);
  assert.equal(r.why, "when this key expires");
});

test("daily and weekly budgets reset at midnight UTC and on Monday", () => {
  const wed = new Date("2026-12-16T15:30:00Z");
  assert.equal(periodStart("once", wed), null);
  assert.equal(periodStart("day", wed)!.toISOString(), "2026-12-16T00:00:00.000Z");
  assert.equal(periodStart("week", wed)!.toISOString(), "2026-12-14T00:00:00.000Z");
  assert.equal(nextReset("week", wed)!.toISOString(), "2026-12-21T00:00:00.000Z");
  assert.equal(periodStart("week", new Date("2026-12-20T23:00:00Z"))!.toISOString(), "2026-12-14T00:00:00.000Z");
});

test("countries map to regions", () => {
  assert.equal(regionOf("US"), "na");
  assert.equal(regionOf("DE"), "eu");
  assert.equal(regionOf("SG"), "asia");
  assert.equal(regionOf("BR"), null);
  assert.equal(regionOf(null), null);
});
