"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { usdg, velvetPay, type CreditReceipt, type Topup } from "@/lib/velvetPay";
import { eth as chosenWallet, short, useModal } from "./Wallet";
import { SpicePanel } from "./SpicePanel";
import { createPublicClient, createWalletClient, custom, defineChain, formatUnits, http, isAddress, parseUnits, toHex } from "viem";
import type { Recommendation } from "@/lib/sizing";
import { isStock, MAIN_STOCKS, MIN_STOCK_USD, STOCK_RATE, stockAbi, STOCKS, tokensFor, type Stock } from "@/lib/stocks";

const MORE_STOCKS = (Object.keys(STOCKS) as Stock[]).filter((k) => !(MAIN_STOCKS as readonly string[]).includes(k));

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
export const SPICE_OPENS = "2026-12-22T10:45:00Z";
const SpiceCheckout = dynamic(() => import("./SpiceCheckout"), {
  ssr: false,
  loading: () => <SpicePanel><p role="status">Loading Spice Flow…</p></SpicePanel>,
});

export type PayMethod = "USDG" | Stock | "vRAM";

interface Quote {
  treasury: `0x${string}`;
  stocks: Record<Stock, { token: `0x${string}`; price: number; answer: string; decimals: number; problem: string | null }>;
}
const fmtTokens = (raw: bigint) => {
  const n = Number(formatUnits(raw, 18));
  return n >= 1 ? n.toFixed(3) : n.toPrecision(3);
};

export function PayModal({ rec, amountUsd, onClose, onPaid, payer, method: initial = "USDG" }: { rec?: Recommendation; amountUsd?: number; onClose: () => void; onPaid?: () => void; payer?: string; method?: PayMethod }) {
  const totalUsd = amountUsd ?? rec?.totalUsd ?? 0;
  const [method, setMethod] = useState<PayMethod>(initial);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState("");
  const stock = isStock(method) ? method : null;
  const more = !!stock && !(MAIN_STOCKS as readonly string[]).includes(stock);
  const q = stock && quote ? quote.stocks[stock] : null;
  const need = q && !q.problem ? tokensFor(totalUsd, BigInt(q.answer), q.decimals) : null;
  const canPay = ready && (method === "USDG" || (!!need && totalUsd >= MIN_STOCK_USD));
  useEffect(() => {
    if (!stock || !ready) return;
    let off = false;
    setQuoteError("");
    fetch(`/api/stocks?s=${stock}`, { cache: "no-store" })
      .then(async (r) => (r.ok ? r.json() : Promise.reject((await r.json().catch(() => ({}))).error)))
      .then((d: Quote) => !off && setQuote(d))
      .catch((e) => !off && setQuoteError(typeof e === "string" ? e : "We couldn't get a stock price just now. Try again in a moment."));
    return () => {
      off = true;
    };
  }, [stock]);
  const [step, setStep] = useState<"idle" | "working" | "done">("idle");
  const flowBusy = useCallback((busy: boolean) => setStep(current => current === "done" ? current : busy ? "working" : "idle"), []);
  const [flow, setFlow] = useState<(Topup & { receipt?: CreditReceipt }) | null>(null);
  // Cross-chain top-ups open to everyone at 1pm Lagos time on 22 Dec 2026.
  // Before then only a visit with ?spice=preview sees the button.
  const spiceOpen = Date.now() >= Date.parse(SPICE_OPENS) || (typeof window !== "undefined" && /[?&]spice=preview\b/.test(window.location.search));
  const canRoute = spiceOpen && ready && env.chainId === usdg.chainId && env.usdg?.toLowerCase() === usdg.address &&
    env.pay && isAddress(env.pay) && payer && isAddress(payer) && totalUsd > 0;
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
      if (stock) return await payStock(stock, account, wallet, reader);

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

  // Stock tokens go straight to the treasury in one transfer. The server values
  // them at the Chainlink price in the block they land in.
  async function payStock(stock: Stock, account: `0x${string}`, wallet: ReturnType<typeof createWalletClient>, reader: ReturnType<typeof createPublicClient>) {
    const fresh: Quote = await fetch(`/api/stocks?s=${stock}`, { cache: "no-store" }).then((r) => r.json());
    const sq = fresh.stocks[stock];
    if (sq.problem) throw new Error(`${sq.problem} Pay with USDG for now.`);
    const raw = tokensFor(totalUsd, BigInt(sq.answer), sq.decimals);
    const [gasMoney, held] = await Promise.all([
      reader.getBalance({ address: account }),
      reader.readContract({ address: STOCKS[stock].token, abi: stockAbi, functionName: "balanceOf", args: [account] }),
    ]);
    if (held < raw) throw new Error(`This wallet holds ${fmtTokens(held)} ${stock}, and this needs about ${fmtTokens(raw)}. Pick a smaller amount or pay with USDG.`);
    if (gasMoney === 0n) throw new Error(`This wallet has no ETH on ${env.chainName} to pay the network fee. Send it a little ETH and try again.`);

    setNote(`Confirm sending ${fmtTokens(raw)} ${stock} to Velvet.`);
    const tx = await wallet.writeContract({ account, chain: null, address: STOCKS[stock].token, abi: stockAbi, functionName: "transfer", args: [fresh.treasury, raw] });
    await reader.waitForTransactionReceipt({ hash: tx });

    setNote("Payment confirmed. Adding your credit.");
    const r = await fetch("/api/topup", { method: "POST", body: JSON.stringify({ txHash: tx }) });
    const d = await r.json().catch(() => ({}));
    if (r.status === 202) throw new Error(d.error);
    if (!r.ok) throw new Error(`Your payment went through, but the credit wasn't added: ${d.error ?? "unknown error"} Keep this transaction: ${tx}`);
    setNote(`Added $${Number(d.addedUsd).toFixed(2)}. Your credit is now $${Number(d.balanceUsd).toFixed(2)}.`);
    onPaid?.();
    setStep("done");
  }

  if (flow) return (
    <div className="veil pay-sheet" role="dialog" aria-modal="true" aria-label="Add credit" onClick={e => e.target === e.currentTarget && step !== "working" && onClose()}>
      <div className="box modal spice">
        {flow.receipt ? (
          <SpicePanel robinhood>
            <div className="spice-success" role="status">
              <svg width="64" height="64" viewBox="0 0 64 64" fill="none" aria-hidden="true">
                <circle cx="32" cy="32" r="31" fill="#153323" stroke="#246a40" />
                <path d="M18 32l10 10 18-20" stroke="#73e99e" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <h3>{flow.receipt.addedUsd ? "Credit added" : "Payment already credited"}</h3>
              <strong>${(flow.receipt.addedUsd || flow.receipt.balanceUsd).toFixed(2)}</strong>
              <p>Available credit for {short(flow.payer)}
                {flow.receipt.addedUsd > 0 && flow.receipt.balanceUsd !== flow.receipt.addedUsd && ` · $${flow.receipt.balanceUsd.toFixed(2)}`}</p>
            </div>
            <button className="btn" onClick={onClose}>Close</button>
          </SpicePanel>
        ) : <>
          <SpiceCheckout order={flow} signedIn={payer} onBusy={flowBusy}
            onPaid={receipt => {
              setStep("done");
              setFlow({ ...flow, receipt });
              onPaid?.();
            }} />
          <button className="ghost" disabled={step === "working"} onClick={() => setFlow(null)}>Back to payment methods</button>
        </>}
      </div>
    </div>
  );

  return (
    <div className="veil pay-sheet" role="dialog" aria-modal="true" aria-label="Add credit" onClick={(e) => e.target === e.currentTarget && step !== "working" && onClose()}>
      <div className={canRoute ? "box modal spice-methods" : "box modal"}>
        <div className="box-head">
          <h2>Add credit</h2>
          {canRoute && <span className="spice-brand"><img src="/spice/robinhood.png" alt="" width="22" height="22" />Robinhood Chain</span>}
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
          <div className="opts pay-with" role="group" aria-label="Pay with">
            {(["USDG", ...MAIN_STOCKS] as PayMethod[]).map((m) => (
              <button key={m} aria-pressed={method === m} disabled={step === "working"} onClick={() => setMethod(m)}>
                {m}
              </button>
            ))}
            <button aria-pressed={more} disabled={step === "working"} onClick={() => setMethod(more ? "USDG" : MORE_STOCKS[0])}>
              More stocks
            </button>
          </div>
          {more && (
            <div className="opts pay-more" role="group" aria-label="More stocks">
              {MORE_STOCKS.map((m) => (
                <button key={m} aria-pressed={method === m} disabled={step === "working"} title={STOCKS[m].name} onClick={() => setMethod(m)}>
                  {m}
                </button>
              ))}
            </div>
          )}
          {stock && (
            <p className="fine" style={{ margin: "0 0 12px" }}>
              {quoteError ? (
                quoteError
              ) : !q ? (
                `Getting the ${stock} price.`
              ) : q.problem ? (
                `${q.problem} Pay with USDG for now.`
              ) : totalUsd < MIN_STOCK_USD ? (
                `Stock payments start at $${MIN_STOCK_USD}.`
              ) : (
                `About ${fmtTokens(need!)} ${stock} (${STOCKS[stock].name} at $${q.price.toFixed(2)} a token). One transfer, straight to Velvet. Credit is given at ${Math.round(STOCK_RATE * 100)}% of the Chainlink price in the block your payment lands in.`
              )}
            </p>
          )}
          {!ready && <p>Payments open at launch. Nothing can be charged from this page yet.</p>}
          {note && <p className={step === "done" ? "ok" : undefined}>{note}</p>}
          {error && <p className="err">{error}</p>}
          {step !== "done" && (
            <button className="btn" disabled={!canPay || step === "working"} onClick={pay}>
              {step === "working" ? "Check your wallet" : `Pay with ${method}`}
            </button>
          )}
          {canRoute && step !== "done" && (
            <button className="btn alt spice-entry" aria-label="Pay from another chain" disabled={step === "working"} onClick={() => {
              setMethod("USDG");
              setNote("");
              setError("");
              setFlow({ payer, pay: env.pay!, dollars: totalUsd.toFixed(2) });
            }}><img src="/spice/spicenet.svg" alt="" width="25" height="25" />Pay from another chain</button>
          )}
          <button className="ghost" disabled={step === "working"} onClick={onClose}>
            {step === "done" ? "Close" : "Not now"}
          </button>
        </div>
      </div>
    </div>
  );
}
