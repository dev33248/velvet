import { encodeFunctionData, erc20Abi, isAddressEqual, parseAbi, parseEventLogs, parseUnits, type Address, type Hex, type Log } from "viem";
import type { BuildActionCallsContext } from "@spicenet-io/spiceflow-ui";

export const velvetPay = parseAbi([
  "function pay(bytes32 orderId, uint256 amount)",
  "event Paid(bytes32 indexed orderId, address indexed payer, uint256 amount)",
]);
export const usdg = { address: "0x5fc5360d0400a0fd4f2af552add042d716f1d168", chainId: 4663, decimals: 6, symbol: "USDG" } as const;

export type Topup = { payer: Address; pay: Address; dollars: string };
export type CreditReceipt = { addedUsd: number; balanceUsd: number };

export function paymentCalls({ payer, pay, dollars }: Topup, orderId: Hex, amount: bigint, ctx: BuildActionCallsContext) {
  if (ctx.chainId !== usdg.chainId || !isAddressEqual(ctx.destinationToken, usdg.address) ||
      !ctx.executorAddress || !isAddressEqual(ctx.executorAddress, payer) || !ctx.beneficiary || !isAddressEqual(ctx.beneficiary, payer) ||
      amount <= 0n || amount !== parseUnits(dollars, usdg.decimals))
    throw new Error("The payment no longer matches your Velvet account or credit amount.");
  return [
    { to: usdg.address, value: 0n, data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [pay, amount] }) },
    { to: pay, value: 0n, data: encodeFunctionData({ abi: velvetPay, functionName: "pay", args: [orderId, amount] }) },
  ];
}

// A delivery or approval hash is never a credit. After an interruption the SDK
// can finish the original order, so verify the confirmed event for this payer.
export async function claimCredit({ pay, payer, dollars }: Topup, receipt: { transactionHash: Hex; status: string; logs: Log[] }): Promise<CreditReceipt> {
  const paid = parseEventLogs({ abi: velvetPay, eventName: "Paid", logs: receipt.logs }).filter(l => isAddressEqual(l.address, pay));
  if (receipt.status !== "success" || paid.length !== 1 || !isAddressEqual(paid[0].args.payer, payer) ||
      paid[0].args.amount !== parseUnits(dollars, usdg.decimals))
    throw new Error("We couldn't verify your VelvetPay payment.");

  const r = await fetch("/api/topup", {
    method: "POST", body: JSON.stringify({ txHash: receipt.transactionHash }), signal: AbortSignal.timeout(15000),
  });
  const d = await r.json();
  // Replaying this receipt after a lost response adds zero and returns the current balance.
  if (r.status !== 200 || d.held || (d.addedUsd !== Number(dollars) && d.addedUsd !== 0) || !Number.isFinite(d.balanceUsd))
    throw new Error("Velvet hasn't confirmed your credit yet.");
  return { addedUsd: d.addedUsd, balanceUsd: d.balanceUsd };
}
