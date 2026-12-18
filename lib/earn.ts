// vEarn: USDG deposited into an outside lending vault through the VelvetEarn contract.
// The tiers here are the vaults that contract is set up with, in the same order.

export interface EarnTier {
  id: number;
  key: "steady" | "stocks";
  name: string;
  vault: `0x${string}`;
  what: string; // where the interest comes from
  risk: string; // said before every deposit
  color: string;
}

export const EARN_TIERS: EarnTier[] = [
  {
    id: 0,
    key: "steady",
    name: "Steady",
    vault: "0xBeEff033F34C046626B8D0A041844C5d1A5409dd",
    what: "Lent through the largest USDG vault on Robinhood Chain, to borrowers who put up more than they borrow.",
    risk: "The lowest rate here and the most cash on hand. It can still lose money if borrowers fail faster than their collateral can be sold.",
    color: "#19e0e6",
  },
  {
    id: 1,
    key: "stocks",
    name: "Stocks",
    vault: "0x99347d5F70D3838763f6Bddcf80304C8aa953B57",
    what: "Lent to people borrowing against tokenized stocks like NVDA. The interest they pay is yours.",
    risk: "A higher rate and more risk. A sharp drop in a stock, most likely at a Monday open, can leave lenders with a loss, and withdrawals can wait when the vault is lent out.",
    color: "#e6e619",
  },
];

export const EARN_ADDRESS = (process.env.NEXT_PUBLIC_EARN_ADDRESS || "") as `0x${string}` | "";
/// Deposits stay closed until the contract is deployed and this is set.
export const earnOpen = () => /^0x[0-9a-fA-F]{40}$/.test(EARN_ADDRESS);

export const vaultAbi = [
  { type: "function", name: "convertToAssets", stateMutability: "view", inputs: [{ name: "shares", type: "uint256" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "totalAssets", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
] as const;

export const earnAbi = [
  { type: "function", name: "deposit", stateMutability: "nonpayable", inputs: [{ name: "tier", type: "uint256" }, { name: "assets", type: "uint256" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "withdraw", stateMutability: "nonpayable", inputs: [{ name: "tier", type: "uint256" }, { name: "assets", type: "uint256" }, { name: "to", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "withdrawAll", stateMutability: "nonpayable", inputs: [{ name: "tier", type: "uint256" }, { name: "to", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "takeInterest", stateMutability: "nonpayable", inputs: [{ name: "tier", type: "uint256" }, { name: "to", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "valueOf", stateMutability: "view", inputs: [{ name: "tier", type: "uint256" }, { name: "user", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "interestOf", stateMutability: "view", inputs: [{ name: "tier", type: "uint256" }, { name: "user", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "withdrawableNow", stateMutability: "view", inputs: [{ name: "tier", type: "uint256" }, { name: "user", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "positions", stateMutability: "view", inputs: [{ name: "tier", type: "uint256" }, { name: "user", type: "address" }], outputs: [{ name: "shares", type: "uint256" }, { name: "principal", type: "uint256" }] },
  { type: "function", name: "tiers", stateMutability: "view", inputs: [{ name: "", type: "uint256" }], outputs: [{ name: "vault", type: "address" }, { name: "cap", type: "uint256" }, { name: "principal", type: "uint256" }, { name: "open", type: "bool" }] },
] as const;

/// A yearly rate from how much one share was worth then and now. Compounded, as a percent.
export function yearlyRate(then: bigint, now: bigint, days: number): number | null {
  if (then <= 0n || now <= 0n || days <= 0) return null;
  const growth = Number(now) / Number(then);
  if (!isFinite(growth)) return null;
  return (Math.pow(growth, 365 / days) - 1) * 100;
}

/// What a deposit earns in a month at a yearly rate, in dollars.
export const monthly = (usd: number, ratePct: number) => (usd * ratePct) / 100 / 12;
