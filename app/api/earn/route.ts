import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { EARN_COOKIE, earnUnlocked } from "@/lib/earnGate";
import { createPublicClient, http } from "viem";
import { EARN_ADDRESS, EARN_TIERS, earnAbi, earnOpen, vaultAbi, yearlyRate } from "@/lib/earn";
import { noteSharePrice, rateFromNotes } from "@/lib/earnRate";
import { db } from "@/lib/server";

export const dynamic = "force-dynamic";

const erc20 = [{ type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "owner", type: "address" }], outputs: [{ type: "uint256" }] }] as const;
const SHARE = 10n ** 24n; // a large round lot of shares, so a week's change shows in the digits
const DAYS = 7;
let kept: { at: number; body: unknown } | null = null;

// Live vEarn numbers, read from the chain: each tier's rate over the last seven days,
// how much is in its vault, and how much of that is sitting unlent.
export async function GET() {
  if (!earnUnlocked(cookies().get(EARN_COOKIE)?.value)) return NextResponse.json({ error: "Locked." }, { status: 401 });
  if (kept && Date.now() - kept.at < 5 * 60_000) return NextResponse.json(kept.body);
  const rpc = process.env.NEXT_PUBLIC_RPC_URL, usdg = process.env.NEXT_PUBLIC_USDG_ADDRESS as `0x${string}` | undefined;
  if (!rpc) return NextResponse.json({ open: false, tiers: EARN_TIERS.map((t) => ({ id: t.id, ratePct: null, vaultUsd: null, idleUsd: null, capUsd: null, inUsd: null })) });
  const chain = createPublicClient({ transport: http(rpc) });
  try {
    const sql = await db().catch(() => null);
    const head = await chain.getBlock();
    const far = await chain.getBlock({ blockNumber: head.number - 200_000n }).catch(() => null);
    const perBlock = far ? Number(head.timestamp - far.timestamp) / 200_000 : 0;
    const past = perBlock > 0 ? head.number - BigInt(Math.round((DAYS * 86400) / perBlock)) : null;
    const tiers = await Promise.all(
      EARN_TIERS.map(async (t) => {
        const read = (blockNumber?: bigint) => chain.readContract({ address: t.vault, abi: vaultAbi, functionName: "convertToAssets", args: [SHARE], blockNumber });
        const [now, then, total, idle, mine] = await Promise.all([
          read(),
          past && past > 0n ? read(past).catch(() => null) : null,
          chain.readContract({ address: t.vault, abi: vaultAbi, functionName: "totalAssets" }).catch(() => null),
          usdg ? chain.readContract({ address: usdg, abi: erc20, functionName: "balanceOf", args: [t.vault] }).catch(() => null) : null,
          earnOpen() ? chain.readContract({ address: EARN_ADDRESS as `0x${string}`, abi: earnAbi, functionName: "tiers", args: [BigInt(t.id)] }).catch(() => null) : null,
        ]);
        const usd = (v: bigint | null) => (v == null ? null : Number(v) / 1e6);
        // the RPC rarely keeps week-old state, so fall back to our own hourly notes
        if (sql) await noteSharePrice(sql, t.id, now).catch(() => {});
        const noted = !then && sql ? await rateFromNotes(sql, t.id, now).catch(() => null) : null;
        return { id: t.id, ratePct: then ? yearlyRate(then, now, DAYS) : noted ? noted.ratePct : null, rateDays: then ? DAYS : noted ? Math.round(noted.days * 10) / 10 : null, vaultUsd: usd(total), idleUsd: usd(idle), capUsd: mine ? usd(mine[1]) : null, inUsd: mine ? usd(mine[2]) : null, taking: mine ? mine[3] : null };
      }),
    );
    const body = { open: earnOpen(), days: DAYS, at: new Date().toISOString(), tiers };
    kept = { at: Date.now(), body };
    return NextResponse.json(body);
  } catch {
    return NextResponse.json({ open: earnOpen(), tiers: EARN_TIERS.map((t) => ({ id: t.id, ratePct: null, vaultUsd: null, idleUsd: null, capUsd: null, inUsd: null })) });
  }
}
