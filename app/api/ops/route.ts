import { NextResponse } from "next/server";
import { db, guard, isOperator, no } from "@/lib/server";
import { bill, credit, liveMachines, stop, toMicro, toUsd } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Operator-only. Needs the header  Authorization: Bearer <CRON_SECRET>.

// GET charges every running machine up to now and stops any whose owner has
// run out of credit. A scheduled job calls this every few minutes.
export async function GET(req: Request) {
  return guard(async () => {
    if (!isOperator(req)) return no(401, "Not allowed.");
    const sql = await db();
    const now = new Date();
    let charged = 0;
    let stopped = 0;
    for (const m of await liveMachines(sql)) {
      const r = await bill(sql, m.id, now);
      charged += r.charged;
      if (r.exhausted && (await stop(sql, m.id, now))) stopped++;
    }
    return NextResponse.json({ ok: true, chargedUsd: toUsd(charged), stopped });
  });
}

// POST { wallet, usd, note } adds test or goodwill credit to a wallet.
export async function POST(req: Request) {
  return guard(async () => {
    if (!isOperator(req)) return no(401, "Not allowed.");
    const { wallet, usd, note } = await req.json().catch(() => ({}));
    if (typeof wallet !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(wallet) || !(Number(usd) > 0) || Number(usd) > 1000 || typeof note !== "string" || !note) {
      return no(400, "Send a wallet, an amount in dollars up to 1000, and a note that is unique to this credit.");
    }
    const r = await credit(await db(), wallet, toMicro(Number(usd)), "adjust", note);
    return NextResponse.json({ applied: r.applied, balanceUsd: toUsd(r.balance) });
  });
}
