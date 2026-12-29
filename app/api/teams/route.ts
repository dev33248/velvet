import { NextResponse } from "next/server";
import { keyView, usage } from "@/lib/allowances";
import { db, guard, no, sessionWallet } from "@/lib/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET: the teams this wallet belongs to, with what it has left to spend in each.
// Picking one in the side panel sends its id as x-velvet-team on rentals.
export async function GET(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    const sql = await db();
    const rows = await sql(`SELECT * FROM allowances WHERE member_wallet = $1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > now()) ORDER BY created_at`, [wallet]);
    const teams = [];
    for (const a of rows) {
      const k = keyView(a, await usage(sql, a));
      teams.push({ id: k.id, owner: String(a.wallet), name: k.name, leftUsd: k.leftUsd, budgetUsd: k.budgetUsd, per: k.per, resetsAt: k.resetsAt, running: k.running });
    }
    return NextResponse.json({ teams });
  });
}
