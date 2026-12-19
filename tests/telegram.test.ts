import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { createMachine, credit, markRunning, migrate, toMicro, type Sql } from "../lib/store";
import { runTelegram, tgLinkCode, tgSay, tgUnlink, tgUseCode } from "../lib/telegram";

async function fresh(): Promise<Sql> {
  const db = new PGlite();
  const sql: Sql = async (text, params = []) => (await db.query(text, params as unknown[])).rows as Record<string, unknown>[];
  await migrate(sql);
  return sql;
}
const A = "0xabc0000000000000000000000000000000000001";
// Telegram is faked: every call is recorded and answered ok.
const sent: { method: string; body: Record<string, unknown> }[] = [];
process.env.TELEGRAM_BOT_TOKEN = "123:test";
globalThis.fetch = (async (url: string, init?: RequestInit) => {
  sent.push({ method: String(url).split("/").pop()!, body: JSON.parse(String(init?.body ?? "{}")) });
  return new Response(JSON.stringify({ ok: true, result: {} }));
}) as typeof fetch;

async function linked(sql: Sql) {
  const code = await tgLinkCode(sql, A);
  assert.equal(await tgUseCode(sql, code, 555, "Eric"), A);
}

test("a link code connects a chat once, and only within its time", async () => {
  const sql = await fresh();
  const code = await tgLinkCode(sql, A);
  assert.equal(await tgUseCode(sql, code, 555, null), A);
  assert.equal(await tgUseCode(sql, code, 666, null), null, "a used code does nothing");
  const old = await tgLinkCode(sql, A);
  await sql(`UPDATE tg_codes SET created_at = now() - interval '16 minutes' WHERE code = $1`, [old]);
  assert.equal(await tgUseCode(sql, old, 666, null), null, "an old code does nothing");
});

test("each alert is sent once, and nothing goes to a wallet without a chat", async () => {
  const sql = await fresh();
  sent.length = 0;
  assert.equal(await tgSay(sql, A, "ready:1", "Your RTX 3090 is ready."), false);
  await linked(sql);
  assert.equal(await tgSay(sql, A, "ready:1", "Your RTX 3090 is ready."), true);
  assert.equal(await tgSay(sql, A, "ready:1", "Your RTX 3090 is ready."), false);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].body.chat_id, 555);
  await tgUnlink(sql, { wallet: A });
  assert.equal(await tgSay(sql, A, "ready:2", "x"), false);
});

test("the sweep warns once near a limit and once when credit is low", async () => {
  const sql = await fresh();
  await linked(sql);
  sent.length = 0;
  // $3.60 an hour with $0.50 of credit: about 8 minutes left. A 20 minute limit started 10 minutes ago.
  await credit(sql, A, toMicro(0.5), "topup", "0xt");
  const m = await createMachine(sql, { wallet: A, gpuModel: "a100", gpuName: "A100", count: 1, setup: "jupyter", rateMicroPerHour: toMicro(3.6), capSeconds: 1200 });
  await markRunning(sql, m.id, new Date(Date.now() - 600_000));
  assert.equal(await runTelegram(sql), 2);
  assert.equal(await runTelegram(sql), 0, "a second sweep sends nothing new");
  const texts = sent.map((s) => String(s.body.text));
  assert.ok(texts.some((t) => /stops in about 10 minutes/.test(t)));
  assert.ok(texts.some((t) => /of credit left/.test(t)));
  // Pushing the limit out earns a fresh warning later.
  await sql(`UPDATE machines SET cap_seconds = 1260 WHERE id = $1`, [m.id]);
  assert.equal(await runTelegram(sql), 1);
});
