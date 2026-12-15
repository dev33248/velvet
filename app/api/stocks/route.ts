import { NextResponse } from "next/server";
import { createPublicClient, http } from "viem";
import { readStockPrice } from "@/lib/stockprice";
import { STOCK_RATE, STOCKS, treasuryAbi, type Stock } from "@/lib/stocks";
import { guard, Unavailable } from "@/lib/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET: what one NVDA or AMD token is worth in credit right now, and where to send it.
export async function GET() {
  return guard(async () => {
    const rpc = process.env.NEXT_PUBLIC_RPC_URL;
    const pay = process.env.NEXT_PUBLIC_VELVETPAY_ADDRESS as `0x${string}` | undefined;
    if (!rpc || !pay) throw new Unavailable("Payments aren't switched on yet.");
    const chain = createPublicClient({ transport: http(rpc) });
    const [treasury, ...prices] = await Promise.all([
      chain.readContract({ address: pay, abi: treasuryAbi, functionName: "treasury" }),
      ...(Object.keys(STOCKS) as Stock[]).map((s) => readStockPrice(chain, s)),
    ]);
    const stocks = Object.fromEntries(
      (Object.keys(STOCKS) as Stock[]).map((s, i) => {
        const p = prices[i];
        return [s, { token: STOCKS[s].token, price: p.usd, answer: p.answer.toString(), decimals: p.decimals, updatedAt: p.updatedAt, creditPerToken: Math.floor(p.usd * STOCK_RATE * 100) / 100, problem: p.problem }];
      }),
    );
    return NextResponse.json({ treasury, rate: STOCK_RATE, stocks }, { headers: { "cache-control": "no-store" } });
  });
}
