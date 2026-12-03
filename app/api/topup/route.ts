import { NextResponse } from "next/server";
import { createPublicClient, http, parseEventLogs } from "viem";
import { db, guard, no, Unavailable } from "@/lib/server";
import { credit, MICRO, toUsd } from "@/lib/store";

export const runtime = "nodejs";

const paidEvent = [
  { type: "event", name: "Paid", inputs: [{ name: "orderId", type: "bytes32", indexed: true }, { name: "payer", type: "address", indexed: true }, { name: "amount", type: "uint256", indexed: false }] },
] as const;
const decimalsAbi = [{ type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] }] as const;

// POST { txHash } turns a confirmed USDG payment into credit for whoever paid.
// The amount is read from the chain, so the caller can't choose it, and each
// payment only counts once.
export async function POST(req: Request) {
  return guard(async () => {
    const rpc = process.env.NEXT_PUBLIC_RPC_URL;
    const pay = process.env.NEXT_PUBLIC_VELVETPAY_ADDRESS as `0x${string}` | undefined;
    const usdg = process.env.NEXT_PUBLIC_USDG_ADDRESS as `0x${string}` | undefined;
    if (!rpc || !pay || !usdg) throw new Unavailable("Payments aren't switched on yet.");

    const { txHash } = await req.json().catch(() => ({}));
    if (typeof txHash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(txHash)) return no(400, "That doesn't look like a transaction.");

    const chain = createPublicClient({ transport: http(rpc) });
    const receipt = await chain.getTransactionReceipt({ hash: txHash as `0x${string}` }).catch(() => null);
    if (!receipt) return no(404, "That payment isn't confirmed yet. Try again in a moment.");
    if (receipt.status !== "success") return no(400, "That payment failed onchain, so nothing was added.");

    const paid = parseEventLogs({ abi: paidEvent, logs: receipt.logs }).filter((l) => l.address.toLowerCase() === pay.toLowerCase());
    if (!paid.length) return no(400, "That transaction isn't a Velvet payment.");

    const decimals = await chain.readContract({ address: usdg, abi: decimalsAbi, functionName: "decimals" });
    const sql = await db();
    let balance = 0;
    let added = 0;
    for (const log of paid) {
      const micro = Number((log.args.amount * BigInt(MICRO)) / 10n ** BigInt(decimals));
      if (micro <= 0) continue;
      const r = await credit(sql, log.args.payer, micro, "topup", `${txHash.toLowerCase()}:${log.logIndex}`);
      if (r.applied) added += micro;
      balance = r.balance;
    }
    return NextResponse.json({ addedUsd: toUsd(added), balanceUsd: toUsd(balance) });
  });
}
