import type { PublicClient } from "viem";
import { feedAbi, MAX_PRICE_AGE_S, STOCKS, stockAbi, type Stock } from "./stocks";

export interface StockPrice {
  answer: bigint;
  decimals: number;
  usd: number;
  updatedAt: number; // unix seconds
  paused: boolean;
  problem: string | null; // why this price can't be used, in plain words
}

// Reads a stock's Chainlink price, at a given block when one is passed.
export async function readStockPrice(chain: Pick<PublicClient, "readContract">, stock: Stock, at?: { blockNumber: bigint; timestamp: number }): Promise<StockPrice> {
  const s = STOCKS[stock];
  const opts = at ? { blockNumber: at.blockNumber } : {};
  const [round, decimals, oraclePaused, tokenPaused] = await Promise.all([
    chain.readContract({ address: s.feed, abi: feedAbi, functionName: "latestRoundData", ...opts }),
    chain.readContract({ address: s.feed, abi: feedAbi, functionName: "decimals" }),
    chain.readContract({ address: s.token, abi: stockAbi, functionName: "oraclePaused", ...opts }),
    chain.readContract({ address: s.token, abi: stockAbi, functionName: "tokenPaused", ...opts }),
  ]);
  const answer = round[1];
  const updatedAt = Number(round[3]);
  const now = at?.timestamp ?? Math.floor(Date.now() / 1000);
  const paused = oraclePaused || tokenPaused;
  const problem =
    answer <= 0n || updatedAt <= 0
      ? `There's no valid ${stock} price right now.`
      : paused
        ? `${stock} is paused for a corporate action, so its price can't be used right now.`
        : now - updatedAt > MAX_PRICE_AGE_S
          ? `The last ${stock} price is too old to use.`
          : null;
  return { answer, decimals: Number(decimals), usd: Number(answer) / 10 ** Number(decimals), updatedAt, paused, problem };
}
