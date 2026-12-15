import { NextResponse } from "next/server";
import { createPublicClient, http, parseEventLogs } from "viem";
import { db, guard, no, Unavailable } from "@/lib/server";
import { readStockPrice } from "@/lib/stockprice";
import { creditMicro, MIN_STOCK_USD, stockByToken, transferEvent, treasuryAbi } from "@/lib/stocks";
import { credit, holdPayment, MICRO, toUsd } from "@/lib/store";

export const runtime = "nodejs";

const paidEvent = [
  { type: "event", name: "Paid", inputs: [{ name: "orderId", type: "bytes32", indexed: true }, { name: "payer", type: "address", indexed: true }, { name: "amount", type: "uint256", indexed: false }] },
] as const;
const decimalsAbi = [{ type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] }] as const;

// POST { txHash } turns a confirmed payment into credit for whoever paid.
// USDG arrives through VelvetPay. NVDA and AMD stock tokens arrive as a plain
// transfer to the treasury and are valued at the Chainlink price in the block
// they landed in. Amounts are read from the chain, so the caller can't choose
// them, and each payment only counts once.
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
    if (!paid.length) return stockTopup(chain, pay, receipt, txHash.toLowerCase());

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

type Chain = ReturnType<typeof createPublicClient>;
type Receipt = NonNullable<Awaited<ReturnType<Chain["getTransactionReceipt"]>>>;

async function stockTopup(chain: Chain, pay: `0x${string}`, receipt: Receipt, txHash: string) {
  const treasury = (await chain.readContract({ address: pay, abi: treasuryAbi, functionName: "treasury" })).toLowerCase();
  const moves = parseEventLogs({ abi: transferEvent, logs: receipt.logs }).filter((l) => stockByToken(l.address) && l.args.to.toLowerCase() === treasury && l.args.value > 0n);
  if (!moves.length) return no(400, "That transaction isn't a Velvet payment.");

  const block = await chain.getBlock({ blockNumber: receipt.blockNumber });
  const at = { blockNumber: receipt.blockNumber, timestamp: Number(block.timestamp) };
  const sql = await db();
  let balance = 0;
  let added = 0;
  const held: string[] = [];
  for (const log of moves) {
    const stock = stockByToken(log.address)!;
    const ref = `${txHash}:${log.logIndex}`;
    // The price at the moment the tokens landed, so waiting to claim can't change it.
    const price = await readStockPrice(chain, stock, at).catch(() => null);
    const micro = price && !price.problem ? creditMicro(log.args.value, price.answer, price.decimals) : 0;
    if (!price || price.problem || micro < MIN_STOCK_USD * MICRO * 0.5) {
      await holdPayment(sql, { ref, wallet: log.args.from, token: stock, raw: log.args.value.toString(), reason: price?.problem ?? "Couldn't read the price for that block." });
      held.push(stock);
      continue;
    }
    const r = await credit(sql, log.args.from, micro, "topup", ref);
    if (r.applied) added += micro;
    balance = r.balance;
  }
  if (held.length && !added)
    return NextResponse.json(
      { addedUsd: 0, held: true, error: `We received your ${held.join(" and ")}, but couldn't price it safely just then. It's held for review and will be credited by hand. Keep this transaction: ${txHash}` },
      { status: 202 },
    );
  return NextResponse.json({ addedUsd: toUsd(added), balanceUsd: toUsd(balance), held: held.length > 0 });
}
