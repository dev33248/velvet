// Paying with Robinhood stock tokens. Shared by the pay pop-up and the server.
// Addresses come from Robinhood's asset list (api.robinhood.com/rhj/assets)
// and Chainlink's Robinhood Chain feed list. All of them use 18 decimals.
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
  // The rest of the compute stack: chips, memory, servers, and the clouds that run GPUs.
  TSM: { name: "TSMC", token: "0x58FfE4a942d3885bAa22D7520691F611EF09e7AA", feed: "0x874cF94aa8eC88Fd9560094dD065f2fB3E41Fc2F" },
  ASML: { name: "ASML", token: "0x47F93d52cBeC7C6D2CfC080e154002370a60dAEA", feed: "0xB4106147E8cce40b7d46124090d373A71b70f87D" },
  MU: { name: "Micron", token: "0xfF080c8ce2E5feadaCa0Da81314Ae59D232d4afD", feed: "0x425EEFdCf05ed6526C3cE61Af99429A228a6d596" },
  INTC: { name: "Intel", token: "0xc72b96e0E48ecd4DC75E1e45396e26300BC39681", feed: "0x3f390C5C24628Ac7C489515402235FeAD71D1913" },
  SNDK: { name: "Sandisk", token: "0xB90A19fF0Af67f7779afF50A882A9CfF42446400", feed: "0xfb133Fa4B7b385802B693a293606682Df47109A3" },
  DELL: { name: "Dell", token: "0x941AE714EC6D8130c7B75d67160Ca08f1e7d11Dd", feed: "0x1C6c8cADBe02E19129c39dDB92281cE4c0bf206b" },
  CRWV: { name: "CoreWeave", token: "0x5f10A1C971B69e47e059e1dC91901B59b3fB49C3", feed: "0xe1b3aABCAFAd1c94708dc1367dcfF8Aa4407487C" },
  NBIS: { name: "Nebius", token: "0x9D9c6684F596F66a64C030B93A886D51Fd4D7931", feed: "0xE1D87B116Ba0fe898998f1D140339D1fA1E09705" },
  ORCL: { name: "Oracle", token: "0xb0992820E760d836549ba69BC7598b4af75dEE03", feed: "0x0e6a64a2B58A6693a531E6c555f3A5d042eEA844" },
  MSFT: { name: "Microsoft", token: "0xe93237C50D904957Cf27E7B1133b510C669c2e74", feed: "0x45C3C877C15E6BA2EBB19eA114Ea508d14C1Af2E" },
  GOOGL: { name: "Alphabet", token: "0x2e0847E8910a9732eB3fb1bb4b70a580ADAD4FE3", feed: "0xF6f373a037c30F0e5010d854385cA89185AE638b" },
  AMZN: { name: "Amazon", token: "0x12f190a9F9d7D37a250758b26824B97CE941bF54", feed: "0xD5a1508ceD74c084eBf3cBe853e2C968fB2a651C" },
  META: { name: "Meta", token: "0xc0D6457C16Cc70d6790Dd43521C899C87ce02f35", feed: "0x7C38C00C30BEe9378381E7B6135d7283356D71b1" },
} as const;
export const MAIN_STOCKS = ["NVDA", "AMD"] as const;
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
