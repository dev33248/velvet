"use client";

import { useState } from "react";
import { eth as chosenWallet, useModal } from "./Wallet";
import { createPublicClient, createWalletClient, custom, defineChain, formatUnits, http, parseUnits, toHex } from "viem";
import type { Recommendation } from "@/lib/sizing";

const env = {
  live: process.env.NEXT_PUBLIC_PAYMENTS_LIVE === "1",
  chainId: Number(process.env.NEXT_PUBLIC_CHAIN_ID),
  chainName: process.env.NEXT_PUBLIC_CHAIN_NAME || "Robinhood Chain",
  rpc: process.env.NEXT_PUBLIC_RPC_URL,
  usdg: process.env.NEXT_PUBLIC_USDG_ADDRESS as `0x${string}` | undefined,
  pay: process.env.NEXT_PUBLIC_VELVETPAY_ADDRESS as `0x${string}` | undefined,
};
const ready = env.live && env.chainId > 0 && !!env.rpc && !!env.usdg && !!env.pay;

const erc20 = [
  { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "owner", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "spender", type: "address" }, { name: "amount", type: "uint256" }], outputs: [{ type: "bool" }] },
] as const;
const velvetPay = [
  { type: "function", name: "pay", stateMutability: "nonpayable", inputs: [{ name: "orderId", type: "bytes32" }, { name: "amount", type: "uint256" }], outputs: [] },
] as const;

export type PayMethod = "USDG" | "NVDA" | "AMD" | "vRAM";

export function PayModal({ rec, amountUsd, onClose, onPaid, payer, method = "USDG" }: { rec?: Recommendation; amountUsd?: number; onClose: () => void; onPaid?: () => void; payer?: string; method?: PayMethod }) {
  const totalUsd = amountUsd ?? rec?.totalUsd ?? 0;
  const canPay = ready && method === "USDG";
  const [step, setStep] = useState<"idle" | "working" | "done">("idle");
  useModal(() => step !== "working" && onClose());
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  async function pay() {
    setError("");
    const eth = chosenWallet() as Parameters<typeof custom>[0] | undefined;
    if (!eth) return setError("No wallet found. Open this page in a browser with a wallet installed.");
    setStep("working");
    try {
      const chain = defineChain({
        id: env.chainId,
        name: env.chainName,
        nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
        rpcUrls: { default: { http: [env.rpc!] } },
      });
      const wallet = createWalletClient({ chain, transport: custom(eth) });
      const reader = createPublicClient({ chain, transport: http(env.rpc) });
      const [account] = await wallet.requestAddresses();
      // Credit goes to whoever pays, so the paying wallet must be the signed-in one.
      if (payer && account.toLowerCase() !== payer.toLowerCase())
        throw new Error(`Your wallet is on ${account.slice(0, 6)}…${account.slice(-4)}, but you're signed in as ${payer.slice(0, 6)}…${payer.slice(-4)}. Switch to that account in your wallet and try again.`);
      try {
        await wallet.switchChain({ id: chain.id });
      } catch {
        await wallet.addChain({ chain });
      }
      const decimals = await reader.readContract({ address: env.usdg!, abi: erc20, functionName: "decimals" });
      const amount = parseUnits(totalUsd.toFixed(2), decimals);
      const orderId = toHex(crypto.getRandomValues(new Uint8Array(32)));

      // Check the wallet can actually pay before asking it to sign anything.
      const [gasMoney, held] = await Promise.all([
        reader.getBalance({ address: account }),
        reader.readContract({ address: env.usdg!, abi: erc20, functionName: "balanceOf", args: [account] }),
      ]);
      if (held < amount)
        throw new Error(`This wallet holds $${formatUnits(held, decimals)} of USDG on ${env.chainName}, and this needs $${totalUsd.toFixed(2)}. Add USDG or pick a smaller amount.`);
      if (gasMoney === 0n) throw new Error(`This wallet has no ETH on ${env.chainName} to pay the network fee. Send it a little ETH and try again.`);

      setNote("Step 1 of 2: allow Velvet to take this payment.");
      const a = await wallet.writeContract({ account, address: env.usdg!, abi: erc20, functionName: "approve", args: [env.pay!, amount] });
      await reader.waitForTransactionReceipt({ hash: a });

      setNote("Step 2 of 2: confirm the payment.");
      const p = await wallet.writeContract({ account, address: env.pay!, abi: velvetPay, functionName: "pay", args: [orderId, amount] });
      await reader.waitForTransactionReceipt({ hash: p });

      setNote("Payment confirmed. Adding your credit.");
      const r = await fetch("/api/topup", { method: "POST", body: JSON.stringify({ txHash: p }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`Your payment went through, but the credit wasn't added: ${d.error ?? "unknown error"} Keep this transaction: ${p}`);
      setNote(`Added $${Number(d.addedUsd).toFixed(2)}. Your credit is now $${Number(d.balanceUsd).toFixed(2)}.`);
      onPaid?.();
      setStep("done");
    } catch (e) {
      const msg = e instanceof Error ? e.message.split("\n")[0] : "The payment didn't go through.";
      setError(
        /rejected|denied/i.test(msg)
          ? "You cancelled the request in your wallet. Nothing was charged."
          : /insufficient funds/i.test(e instanceof Error ? e.message : "")
            ? `This wallet doesn't have enough ETH on ${env.chainName} for the network fee. Send it a little ETH and try again.`
            : msg,
      );
      setStep("idle");
    }
  }

  return (
    <div className="veil" role="dialog" aria-modal="true" aria-label="Add credit" onClick={(e) => e.target === e.currentTarget && step !== "working" && onClose()}>
      <div className="box modal">
        <div className="box-head">
          <h2>Add credit</h2>
        </div>
        <div className="body">
          <div className="card" style={{ width: "100%", marginBottom: 14 }}>
            {rec ? (
              <>
                <h3>
                  {rec.count > 1 ? `${rec.count} x ` : ""}
                  {rec.gpu.name}
                </h3>
                <dl>
                  <dt>Setup</dt>
                  <dd>{rec.setup.name}</dd>
                  <dt>Runs for</dt>
                  <dd>about {rec.hours} hours</dd>
                </dl>
              </>
            ) : (
              <small>Credit works on any GPU. What you don't use stays in your account.</small>
            )}
            <div className="total" style={{ marginBottom: 0 }}>
              ${totalUsd.toFixed(2)} in {method}
            </div>
          </div>
          {!ready && <p>Payments open at launch. Nothing can be charged from this page yet.</p>}
          {ready && method !== "USDG" && <p>Paying with {method} opens soon. For now, go back and choose USDG.</p>}
          {note && <p className={step === "done" ? "ok" : undefined}>{note}</p>}
          {error && <p className="err">{error}</p>}
          {step !== "done" && (
            <button className="btn" disabled={!canPay || step === "working"} onClick={pay}>
              {step === "working" ? "Check your wallet" : `Pay with ${method}`}
            </button>
          )}
          <button className="ghost" disabled={step === "working"} onClick={onClose}>
            {step === "done" ? "Close" : "Not now"}
          </button>
        </div>
      </div>
    </div>
  );
}
