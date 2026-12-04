import { NextResponse } from "next/server";
import { db, guard, no, sessionWallet } from "@/lib/server";
import { account, toUsd } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The signed-in wallet's balance and machines.
export async function GET(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    const a = await account(await db(), wallet);
    return NextResponse.json({
      wallet,
      balanceUsd: toUsd(a.balanceMicro),
      machines: a.machines.map((m) => ({
        id: m.id,
        gpu: m.gpu_name,
        count: m.gpu_count,
        setup: m.setup,
        usdPerHour: toUsd(m.rate_micro_per_hour),
        status: m.status,
        startedAt: m.started_at,
        stoppedAt: m.stopped_at,
        url: m.url,
        access: m.status === "running" ? m.access : null,
        note: m.note,
        spentUsd: toUsd(m.spent_micro),
      })),
    });
  });
}
