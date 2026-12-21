import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createMachine, migrate, toMicro, type Sql } from "../lib/store";
import { defaultFolder, makeWorkspace, myWorkspaces, removeWorkspace, workspaceByName } from "../lib/workspaces";

async function fresh(): Promise<Sql> {
  const db = new PGlite();
  const sql: Sql = async (text, params = []) => (await db.query(text, params as unknown[])).rows as Record<string, unknown>[];
  await migrate(sql);
  return sql;
}
const A = "0xabc0000000000000000000000000000000000001", B = "0xabc0000000000000000000000000000000000002";

test("workspace names are per wallet and ignore case", async () => {
  const sql = await fresh();
  const w1 = await makeWorkspace(sql, A, "Flux runs", "/home/jovyan");
  const again = await makeWorkspace(sql, A, "flux RUNS", "/somewhere/else");
  assert.equal(again.id, w1.id, "the same name is the same workspace");
  assert.equal(again.folder, "/home/jovyan", "and keeps its folder");
  assert.equal((await workspaceByName(sql, A, "FLUX runs"))?.id, w1.id);
  assert.equal(await workspaceByName(sql, B, "Flux runs"), null, "another wallet can't see it");
  await makeWorkspace(sql, B, "Flux runs", "/root");
  assert.equal((await myWorkspaces(sql, B)).length, 1);
});

test("removing a workspace unlinks it from machines, and only its owner can", async () => {
  const sql = await fresh();
  const ws = await makeWorkspace(sql, A, "main", "/root/workspace");
  const m = await createMachine(sql, { wallet: A, gpuModel: "rtx3090", gpuName: "RTX 3090", count: 1, setup: "jupyter", rateMicroPerHour: toMicro(0.22) });
  await sql(`UPDATE machines SET workspace_id = $2, workspace_state = 'done' WHERE id = $1`, [m.id, ws.id]);
  assert.equal(await removeWorkspace(sql, B, ws.id), false);
  assert.equal(await removeWorkspace(sql, A, ws.id), true);
  const [row] = await sql(`SELECT workspace_id FROM machines WHERE id = $1`, [m.id]);
  assert.equal(row.workspace_id, null);
});

test("each setup has a sensible folder to keep", () => {
  assert.equal(defaultFolder("jupyter"), "/home/jovyan");
  assert.equal(defaultFolder("custom"), "/root/workspace", "never the whole disk");
});
