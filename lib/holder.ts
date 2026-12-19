// Holder price: wallets holding at least HOLDER_MIN $VVET pay HOLDER_OFF less
// on every machine. The balance is read on chain when a machine starts, and
// the price it starts at stays for the whole rental.
import { createPublicClient, http, parseAbi } from "viem";
import { VVET } from "./token";

export const HOLDER_MIN = 1_000_000;
export const HOLDER_OFF = 0.2;

const ABI = parseAbi(["function balanceOf(address) view returns (uint256)", "function decimals() view returns (uint8)"]);

// What a holder pays for a rate. Kept to a hundredth of a cent so cheap
// cards still get the full 20% instead of a rounded cent.
export const holderRate = (usdPerHour: number) => Math.round(usdPerHour * (1 - HOLDER_OFF) * 10000) / 10000;
export const isHolderBalance = (tokens: number | null) => tokens != null && tokens >= HOLDER_MIN;

const seen = new Map<string, { at: number; tokens: number | null }>();

// The wallet's $VVET, or null when the chain can't be read. A failed read
// means no discount, never a wrong one. Readings are kept for a minute.
export async function vvetBalance(wallet: string): Promise<number | null> {
  const k = wallet.toLowerCase();
  const hit = seen.get(k);
  if (hit && Date.now() - hit.at < 60_000) return hit.tokens;
  // A local test can name holder wallets. Never read in production.
  if (process.env.NODE_ENV !== "production" || process.env.VERCEL_ENV === "preview") {
    const fake = (process.env.HOLDER_TEST_WALLETS ?? "").toLowerCase().split(",").map((x) => x.trim());
    if (fake.includes(k)) return HOLDER_MIN * 2;
  }
  const rpc = process.env.NEXT_PUBLIC_RPC_URL;
  let tokens: number | null = null;
  if (rpc && /^0x[0-9a-f]{40}$/.test(k)) {
    try {
      const chain = createPublicClient({ transport: http(rpc, { timeout: 4000 }) });
      const token = VVET.address as `0x${string}`;
      const [raw, dec] = await Promise.all([
        chain.readContract({ address: token, abi: ABI, functionName: "balanceOf", args: [k as `0x${string}`] }),
        chain.readContract({ address: token, abi: ABI, functionName: "decimals" }),
      ]);
      tokens = Number(raw / 10n ** BigInt(dec));
    } catch {
      tokens = null;
    }
  }
  seen.set(k, { at: Date.now(), tokens });
  return tokens;
}

export async function isHolder(wallet: string): Promise<boolean> {
  return isHolderBalance(await vvetBalance(wallet));
}
