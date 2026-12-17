import { NextResponse } from "next/server";
import { actBalanceUsd } from "@/lib/akash";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Whether Velvet can start a new machine right now. Each start sets aside at
// least 5 ACT on Akash; when the wallet can't cover one, the rent window says
// so up front instead of letting an order fail. Checked at most once a minute.
let kept: { at: number; busy: boolean } | null = null;
export async function GET() {
  if (process.env.LAUNCH_MODE !== "live") return NextResponse.json({ busy: false });
  if (!kept || Date.now() - kept.at > 60_000) {
    const act = await actBalanceUsd().catch(() => null);
    kept = { at: Date.now(), busy: act !== null && act < 5.5 };
  }
  return NextResponse.json({ busy: kept.busy }, { headers: { "cache-control": "no-store" } });
}
