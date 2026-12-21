// One API for every model you run: an OpenAI-style address on velvet.computer
// that sends each request to one of the caller's running API model machines.
// Machines are billed by the second as always; the router itself is free.
import type { AkashState } from "./akash";
import type { Sql } from "./store";

export type Target = { id: string; model: string; url: string; key: string };

// The caller's running API machines, each with the model it serves.
export async function targets(sql: Sql, wallet: string, keyId: string | null): Promise<Target[]> {
  const rows = await sql(
    `SELECT id, url, akash FROM machines WHERE wallet = $1 AND status = 'running' AND setup = 'model' AND url LIKE 'http%'
     ${keyId ? "AND allowance_id = $2" : ""} ORDER BY started_at`,
    keyId ? [wallet.toLowerCase(), keyId] : [wallet.toLowerCase()],
  );
  return rows
    .map((r) => ({ r, spec: (r.akash as AkashState | null)?.spec }))
    .filter(({ spec }) => spec?.hf?.mode === "api" && spec.secret)
    .map(({ r, spec }) => ({ id: r.id, model: spec!.hf!.repo, url: String(r.url).replace(/\/+$/, ""), key: spec!.secret }));
}

// Spreads requests over machines serving the same model.
let turn = 0;
export function pick(list: Target[], model: unknown): Target | null {
  const want = typeof model === "string" ? model.trim().toLowerCase() : "";
  const same = want && want !== "auto" ? list.filter((t) => t.model.toLowerCase() === want || t.model.toLowerCase().endsWith(`/${want}`)) : list;
  if (!same.length) return null;
  return same[turn++ % same.length];
}

// Sends the request on and streams the answer back as it comes.
export async function forward(t: Target, path: string, body: Record<string, unknown>): Promise<Response> {
  const up = await fetch(`${t.url}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${t.key}` },
    body: JSON.stringify({ ...body, model: t.model }),
    signal: AbortSignal.timeout(280_000),
  });
  const headers = new Headers({ "content-type": up.headers.get("content-type") ?? "application/json", "cache-control": "no-store", "x-velvet-machine": t.id });
  return new Response(up.body, { status: up.status, headers });
}

export const oaiError = (status: number, message: string, type = "invalid_request_error") =>
  Response.json({ error: { message, type } }, { status });
