import { NextResponse } from "next/server";
import { GPU_NAMES } from "@/lib/catalog";
import { keyView, newSecret, PERS, tokenFor, usage, type Per } from "@/lib/allowances";
import { halt } from "@/lib/launch";
import { db, guard, no, sessionWallet } from "@/lib/server";
import { toMicro } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_KEYS = 20;

// Allowances: keys for AI agents that spend from your credit within limits you set.
// Only a signed-in wallet can make or change keys. A key can't make more keys.
// GET lists your keys with what each has spent.
// POST { name, budgetUsd, per?, maxUsdPerHour?, maxMinutes?, models?, expiresInDays? } makes one
//   and returns its token once.
// POST { raise: id, budgetUsd } changes a key's budget.
// DELETE ?id= revokes a key and stops every machine it started.
export async function GET(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first. An agent key can't see or change keys.");
    const sql = await db();
    const rows = await sql(`SELECT * FROM allowances WHERE wallet = $1 ORDER BY revoked_at IS NOT NULL, created_at DESC LIMIT 50`, [wallet]);
    const keys = [];
    for (const a of rows) keys.push(keyView(a, await usage(sql, a)));
    return NextResponse.json({ keys });
  });
}

export async function POST(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first. An agent key can't make or change keys.");
    const body = await req.json().catch(() => ({}));
    const sql = await db();
    const budget = Number(body.budgetUsd);
    if (!(budget >= 1 && budget <= 5000)) return no(400, "A budget must be between $1 and $5,000.");

    if (typeof body.raise === "string") {
      const r = await sql(`UPDATE allowances SET budget_micro = $3 WHERE id = $1 AND wallet = $2 AND revoked_at IS NULL RETURNING *`, [body.raise, wallet, toMicro(budget)]);
      if (!r.length) return no(404, "That key isn't live, or isn't yours.");
      return NextResponse.json({ key: keyView(r[0], await usage(sql, r[0])) });
    }

    const name = String(body.name ?? "").trim().slice(0, 40);
    // A teammate: their own wallet spends from your credit, within this budget. No token to hand over.
    const member = body.member == null || body.member === "" ? null : String(body.member).trim().toLowerCase();
    if (member !== null && !/^0x[0-9a-f]{40}$/.test(member)) return no(400, "That isn't a wallet address. It starts with 0x and has 42 characters.");
    if (member === wallet) return no(400, "That's your own wallet.");
    if (!name) return no(400, member ? "Give your teammate a name, so you know whose spending is whose." : "Give the key a name, like the agent that will use it.");
    const per = (body.per ?? "once") as Per;
    if (!PERS.includes(per)) return no(400, "per must be once, day or week.");
    const rate = body.maxUsdPerHour == null || body.maxUsdPerHour === "" ? null : Number(body.maxUsdPerHour);
    if (rate !== null && !(rate >= 0.1 && rate <= 500)) return no(400, "A top hourly rate must be between $0.10 and $500.");
    const minutes = body.maxMinutes == null || body.maxMinutes === "" ? null : Number(body.maxMinutes);
    if (minutes !== null && !(Number.isInteger(minutes) && minutes >= 5 && minutes <= 10080)) return no(400, "A time limit per machine must be a whole number of minutes from 5 to 10080.");
    const models = Array.isArray(body.models) && body.models.length ? [...new Set(body.models.map(String))] : null;
    if (models && models.some((m) => !GPU_NAMES[m as string])) return no(400, `Unknown GPU. Use ids like ${Object.keys(GPU_NAMES).slice(0, 4).join(", ")}.`);
    const days = body.expiresInDays == null || body.expiresInDays === "" ? null : Number(body.expiresInDays);
    if (days !== null && !(days >= 1 && days <= 365)) return no(400, "A key can last from 1 to 365 days.");

    const [{ n }] = await sql(`SELECT count(*)::int AS n FROM allowances WHERE wallet = $1 AND revoked_at IS NULL`, [wallet]);
    if (n >= MAX_KEYS) return no(429, `You can have ${MAX_KEYS} live keys. Revoke one first.`);

    if (member && (await sql(`SELECT 1 FROM allowances WHERE wallet = $1 AND member_wallet = $2 AND revoked_at IS NULL`, [wallet, member])).length)
      return no(409, "That wallet is already on your team. Raise its budget instead.");
    const { secret, tokenHash } = newSecret();
    const [a] = await sql(
      `INSERT INTO allowances (wallet, name, token_hash, budget_micro, per, max_rate_micro, max_minutes, models, expires_at, member_wallet)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
      [wallet, name, tokenHash, toMicro(budget), per, rate === null ? null : toMicro(rate), minutes, models, days === null ? null : new Date(Date.now() + days * 86_400_000).toISOString(), member],
    );
    // A teammate's entry has no token: they sign in with their own wallet.
    return NextResponse.json({ ...(member ? {} : { token: tokenFor(a.id, secret) }), key: keyView(a, await usage(sql, a)) });
  });
}

export async function DELETE(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!/^[0-9a-f-]{36}$/.test(id)) return no(400, "Which key?");
    const sql = await db();
    const r = await sql(`UPDATE allowances SET revoked_at = coalesce(revoked_at, now()) WHERE id = $1 AND wallet = $2 RETURNING id`, [id, wallet]);
    if (!r.length) return no(404, "That key isn't yours.");
    // A revoked key's machines stop now, not when their timers run out.
    let stopped = 0;
    for (const m of await sql(`SELECT id FROM machines WHERE allowance_id = $1 AND status IN ('starting','running')`, [id])) if (await halt(sql, m.id, wallet, "Stopped because its agent key was revoked.")) stopped++;
    return NextResponse.json({ ok: true, stopped });
  });
}
