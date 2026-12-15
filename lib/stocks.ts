// Paying with Robinhood stock tokens. Shared by the pay pop-up and the server.
// Addresses come from Robinhood's asset list (api.robinhood.com/rhj/assets)
// and Chainlink's Robinhood Chain feed list. Both tokens use 18 decimals.
// The Chainlink price already includes the token's corporate-action
// multiplier, so value = raw token amount x feed price.

export const STOCKS = {
  NVDA: {
    name: "NVIDIA",
    token: "0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC",
    feed: "0x379EC4f7C378F34a1B47E4F3cbeBCbAC3E8E9F15",
  },
  AMD: {
    name: "AMD",
    token: "0x86923f96303D656E4aa86D9d42D1e57ad2023fdC",
    feed: "0x943A29E7ae51A4798823ca9eEd2ed533B2A22C72",
  },
} as const;
export type Stock = keyof typeof STOCKS;
export const isStock = (s: string): s is Stock => s in STOCKS;
export const stockByToken = (addr: string): Stock | null =>
  (Object.keys(STOCKS) as Stock[]).find((k) => STOCKS[k].token.toLowerCase() === addr.toLowerCase()) ?? null;

// Credit is given at 99% of the Chainlink price. The feed can move up to
// 0.5% before it updates, and stock prices move while a payment confirms.
export const STOCK_RATE = 0.99;
// The feeds follow US market hours (24/5) and update at least daily, so the
// last price can be a weekend old. Older than this and we don't accept it.
export const MAX_PRICE_AGE_S = 4 * 86400;
export const MIN_STOCK_USD = 1;

export const feedAbi = [
  { type: "function", name: "latestRoundData", stateMutability: "view", inputs: [], outputs: [{ name: "roundId", type: "uint80" }, { name: "answer", type: "int256" }, { name: "startedAt", type: "uint256" }, { name: "updatedAt", type: "uint256" }, { name: "answeredInRound", type: "uint80" }] },
  { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
] as const;
export const stockAbi = [
  { type: "function", name: "oraclePaused", stateMutability: "view", inputs: [], outputs: [{ type: "bool" }] },
  { type: "function", name: "tokenPaused", stateMutability: "view", inputs: [], outputs: [{ type: "bool" }] },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "owner", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "transfer", stateMutability: "nonpayable", inputs: [{ name: "to", type: "address" }, { name: "amount", type: "uint256" }], outputs: [{ type: "bool" }] },
] as const;
export const transferEvent = [
  { type: "event", name: "Transfer", inputs: [{ name: "from", type: "address", indexed: true }, { name: "to", type: "address", indexed: true }, { name: "value", type: "uint256", indexed: false }] },
] as const;
export const treasuryAbi = [{ type: "function", name: "treasury", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] }] as const;

// Micro-dollars of credit for a raw token amount at a feed answer.
export function creditMicro(raw: bigint, answer: bigint, feedDecimals: number): number {
  // raw has 18 decimals, answer has feedDecimals, credit has 6 (micro-dollars).
  const micro = (raw * answer * BigInt(Math.round(STOCK_RATE * 10000))) / (10n ** BigInt(18 + feedDecimals - 6) * 10000n);
  return Number(micro);
}

// Raw token amount needed for a dollar amount, rounded up so it never falls short.
export function tokensFor(usd: number, answer: bigint, feedDecimals: number): bigint {
  const micro = BigInt(Math.round(usd * 1e6));
  const num = micro * 10n ** BigInt(18 + feedDecimals - 6) * 10000n;
  const den = answer * BigInt(Math.round(STOCK_RATE * 10000));
  return (num + den - 1n) / den;
}
