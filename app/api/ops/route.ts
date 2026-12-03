import { NextResponse } from "next/server";
import { db, guard, isOperator, no } from "@/lib/server";
import { credit, toMicro, toUsd } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Operator-only. Needs the header  Authorization: Bearer <CRON_SECRET>.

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
