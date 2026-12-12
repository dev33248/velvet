import { NextResponse } from "next/server";
import { db, guard, no, sessionWallet } from "@/lib/server";
import { settle } from "@/lib/launch";
import { account, capAt, runningFor, toUsd } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// The signed-in wallet's balance and machines.
export async function GET(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    const sql = await db();
    // Bring this wallet up to date first, so the numbers are current and a
    // machine that hit its limit or ran out of credit is already stopped.
    await settle(sql, await runningFor(sql, wallet));
    const a = await account(sql, wallet);
    const burn = a.machines.filter((m) => m.status === "running").reduce((n, m) => n + Number(m.rate_micro_per_hour), 0);
    return NextResponse.json({
      wallet,
      balanceUsd: toUsd(a.balanceMicro),
      // How long the credit lasts at the rate of everything running now, or null when nothing is.
      creditSecondsLeft: burn > 0 ? Math.floor((a.balanceMicro / burn) * 3600) : null,
      machines: a.machines.map((m) => ({
        id: m.id,
        gpu: m.gpu_name,
        model: m.gpu_model,
        memoryGb: Number(/(\d+) GB$/.exec(m.gpu_name)?.[1] ?? 0) || null,
        count: m.gpu_count,
        setup: m.setup,
        usdPerHour: toUsd(m.rate_micro_per_hour),
        status: m.status,
        startedAt: m.started_at,
        stoppedAt: m.stopped_at,
        url: m.url,
        access: m.status === "running" ? m.access : null,
        note: m.note,
        shareLink: m.status === "running" && m.share_code ? `https://www.velvet.computer/go/${m.share_code}` : null,
        capLabel: m.cap_label ?? null,
        capAt: m.status === "running" ? (capAt(m)?.toISOString() ?? null) : null,
        spentUsd: toUsd(m.spent_micro),
      })),
    });
  });
}
