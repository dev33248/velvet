import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { migrate, type Sql } from "../lib/store";
import { noteSharePrice, rateFromNotes } from "../lib/earnRate";

test("the rate comes from our own hourly notes once there are a few hours of them", async () => {
  const db = new PGlite();
  const sql: Sql = async (text, params = []) => (await db.query(text, params as unknown[])).rows as Record<string, unknown>[];
  await migrate(sql);
  await noteSharePrice(sql, 0, 1_000_000n);
  await noteSharePrice(sql, 0, 1_000_100n); // within the hour: not written again
  assert.equal((await sql(`SELECT count(*)::int AS n FROM earn_snaps`))[0].n, 1);
  assert.equal(await rateFromNotes(sql, 0, 1_000_100n), null, "too soon to say");
  await sql(`UPDATE earn_snaps SET at = now() - interval '1 day'`);
  const r = await rateFromNotes(sql, 0, 1_000_137n); // ~0.0137% a day, about 5% a year
  assert.ok(r && r.ratePct > 4.9 && r.ratePct < 5.2, String(r?.ratePct));
  assert.ok(r && Math.abs(r.days - 1) < 0.01);
});
