import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { cleanLabel, migrate, renameMachine, type Sql } from "../lib/store";

test("a machine can be named, renamed and cleared, only by its owner", async () => {
  const db = new PGlite();
  const sql: Sql = async (text, params = []) => (await db.query(text, params as unknown[])).rows as Record<string, unknown>[];
  await migrate(sql);
  const [m] = await sql(`INSERT INTO machines (wallet, gpu_model, gpu_name, gpu_count, setup, rate_micro_per_hour, status) VALUES ('0xaa', 'rtx3090', 'RTX 3090', 1, 'jupyter', 220000, 'running') RETURNING id`);
  const id = String(m.id);
  assert.equal(await renameMachine(sql, id, "0xAA", "Flux trainer"), true);
  assert.equal((await sql(`SELECT label FROM machines WHERE id = $1`, [id]))[0].label, "Flux trainer");
  assert.equal(await renameMachine(sql, id, "0xbb", "mine now"), false);
  assert.equal(await renameMachine(sql, id, "0xaa", ""), true);
  assert.equal((await sql(`SELECT label FROM machines WHERE id = $1`, [id]))[0].label, null);
  assert.equal(cleanLabel("  <b>render\n box</b> "), "b render box /b");
  assert.equal(cleanLabel("x".repeat(90)).length, 40);
});
