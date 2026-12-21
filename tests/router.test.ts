import assert from "node:assert/strict";
import { test } from "node:test";
import { forward, pick, type Target } from "../lib/router";

const T = (id: string, model: string): Target => ({ id, model, url: `http://m-${id}`, key: `k-${id}` });

test("requests go to a machine serving the asked model, spread across copies", () => {
  const list = [T("a", "Qwen/Qwen3-8B"), T("b", "Qwen/Qwen3-8B"), T("c", "google/gemma-3-12b")];
  const first = pick(list, "Qwen/Qwen3-8B")!, second = pick(list, "qwen/qwen3-8b")!;
  assert.notEqual(first.id, second.id, "two copies share the load");
  assert.equal(pick(list, "gemma-3-12b")?.id, "c", "the short name works too");
  assert.equal(pick(list, "nope"), null);
  assert.ok(pick(list, "auto"), "auto takes any running model");
});

test("the machine's own key and model name are used, and the answer streams back", async () => {
  let seen: { url: string; auth: string | null; body: Record<string, unknown> } | null = null;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    seen = { url, auth: new Headers(init.headers).get("authorization"), body: JSON.parse(String(init.body)) };
    return new Response("data: hi\n\n", { headers: { "content-type": "text/event-stream" } });
  }) as typeof fetch;
  const r = await forward(T("a", "Qwen/Qwen3-8B"), "/v1/chat/completions", { model: "qwen3-8b", stream: true, messages: [] });
  assert.equal(seen!.url, "http://m-a/v1/chat/completions");
  assert.equal(seen!.auth, "Bearer k-a");
  assert.equal(seen!.body.model, "Qwen/Qwen3-8B", "the served name, not what the caller typed");
  assert.equal(r.headers.get("content-type"), "text/event-stream");
  assert.equal(await r.text(), "data: hi\n\n");
});
