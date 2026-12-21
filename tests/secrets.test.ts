import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
process.env.SESSION_SECRET ??= "test-session-secret-0123456789";
import { migrate, type Sql } from "../lib/store";
import { deleteSecret, listSecrets, loadSecrets, nameProblem, seal, setSecret, unseal } from "../lib/secrets";
import { buildSdl } from "../lib/akash";

async function fresh(): Promise<Sql> {
  const db = new PGlite();
  const sql: Sql = async (text, params = []) => (await db.query(text, params as unknown[])).rows as Record<string, unknown>[];
  await migrate(sql);
  return sql;
}
const A = "0xabc0000000000000000000000000000000000001";

test("secrets are stored sealed, listed by name only, and loaded by name", async () => {
  const sql = await fresh();
  await setSecret(sql, A, "HF_TOKEN", "hf_abc123");
  const [row] = await sql(`SELECT value_sealed FROM secrets`);
  assert.ok(!String(row.value_sealed).includes("hf_abc123"), "the value is never stored in the clear");
  assert.deepEqual((await listSecrets(sql, A)).map((s) => s.name), ["HF_TOKEN"]);
  assert.ok(!JSON.stringify(await listSecrets(sql, A)).includes("hf_abc"), "listing never shows the value");
  assert.deepEqual(await loadSecrets(sql, A, ["HF_TOKEN"]), { env: { HF_TOKEN: "hf_abc123" } });
  assert.deepEqual(await loadSecrets(sql, A, ["HF_TOKEN", "NOPE"]), { missing: "NOPE" });
  assert.deepEqual(await loadSecrets(sql, "0xabc0000000000000000000000000000000000002", ["HF_TOKEN"]), { missing: "HF_TOKEN" }, "another wallet can't load it");
  await deleteSecret(sql, A, "HF_TOKEN");
  assert.equal((await listSecrets(sql, A)).length, 0);
});

test("names must be plain and can't take over a setup's own variables", () => {
  assert.equal(nameProblem("HF_TOKEN"), null);
  assert.ok(nameProblem("hf token"));
  assert.ok(nameProblem("PASSWORD"));
  assert.ok(nameProblem("JUPYTER_TOKEN"));
  assert.ok(nameProblem("NVIDIA_VISIBLE_DEVICES"));
});

test("a sealed box opens only with the server key and can't be altered", () => {
  const box = seal({ A: "1" });
  assert.deepEqual(unseal(box), { A: "1" });
  const b = Buffer.from(box, "base64"); b[b.length - 1] ^= 1;
  assert.throws(() => unseal(b.toString("base64")));
});

test("secrets land in the machine's environment without replacing the setup's own", () => {
  const sdl = buildSdl({ setup: "jupyter", model: "rtx3090", count: 1, maxUsdPerHour: 1, secret: "s3cret", envSealed: seal({ HF_TOKEN: "hf_x", JUPYTER_TOKEN: "evil" }) }) as unknown as { services: Record<string, { env?: string[] }> };
  const env = Object.values(sdl.services)[0].env ?? [];
  assert.ok(env.includes("HF_TOKEN=hf_x"));
  assert.ok(env.includes("JUPYTER_TOKEN=s3cret") && !env.includes("JUPYTER_TOKEN=evil"));
});
