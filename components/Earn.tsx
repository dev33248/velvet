"use client";

import { useEffect, useState } from "react";
import { createPublicClient, createWalletClient, custom, defineChain, formatUnits, http, parseUnits } from "viem";
import { eth as chosenWallet, useAccount, useModal } from "./Wallet";
import { EARN_ADDRESS, EARN_TIERS, earnAbi, earnOpen, monthly, type EarnTier } from "@/lib/earn";

const env = { chainId: Number(process.env.NEXT_PUBLIC_CHAIN_ID), chainName: process.env.NEXT_PUBLIC_CHAIN_NAME || "Robinhood Chain", rpc: process.env.NEXT_PUBLIC_RPC_URL, usdg: process.env.NEXT_PUBLIC_USDG_ADDRESS as `0x${string}` | undefined };
const erc20 = [
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ name: "owner", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "allowance", stateMutability: "view", inputs: [{ name: "owner", type: "address" }, { name: "spender", type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "spender", type: "address" }, { name: "amount", type: "uint256" }], outputs: [{ type: "bool" }] },
] as const;

type Live = { id: number; ratePct: number | null; rateDays?: number | null; vaultUsd: number | null; idleUsd: number | null; capUsd: number | null; inUsd: number | null; taking?: boolean | null };
type Mine = { value: number; deposit: number; interest: number; ready: number };
const money = (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(n >= 1e8 ? 0 : 1)}M` : n >= 1e4 ? `$${Math.round(n / 1e3)}K` : `$${n.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`);
const rate = (r: number | null | undefined) => (r == null ? "…" : `${r.toFixed(r >= 10 ? 1 : 2)}%`);
const chainOf = () => defineChain({ id: env.chainId, name: env.chainName, nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [env.rpc!] } } });

export function Earn() {
  const { address } = useAccount();
  const open = earnOpen() && !!env.rpc && !!env.usdg && env.chainId > 0;
  const [live, setLive] = useState<Live[] | null>(null);
  const [mine, setMine] = useState<Record<number, Mine>>({});
  const [held, setHeld] = useState<number | null>(null);
  const [what, setWhat] = useState<{ tier: EarnTier; mode: "in" | "out" } | null>(null);

  const loadLive = () =>
    fetch("/api/earn")
      .then((r) => r.json())
      .then((d) => setLive(d.tiers))
      .catch(() => setLive([]));
  async function loadMine() {
    if (!open || !address) return void (setMine({}), setHeld(null));
    const reader = createPublicClient({ chain: chainOf(), transport: http(env.rpc) });
    const who = address as `0x${string}`;
    const out: Record<number, Mine> = {};
    for (const t of EARN_TIERS) {
      const [value, pos, ready] = await Promise.all([
        reader.readContract({ address: EARN_ADDRESS as `0x${string}`, abi: earnAbi, functionName: "valueOf", args: [BigInt(t.id), who] }),
        reader.readContract({ address: EARN_ADDRESS as `0x${string}`, abi: earnAbi, functionName: "positions", args: [BigInt(t.id), who] }),
        reader.readContract({ address: EARN_ADDRESS as `0x${string}`, abi: earnAbi, functionName: "withdrawableNow", args: [BigInt(t.id), who] }),
      ]).catch(() => [0n, [0n, 0n] as const, 0n] as const);
      const v = Number(formatUnits(value, 6)), d = Number(formatUnits(pos[1], 6));
      out[t.id] = { value: v, deposit: d, interest: Math.max(0, v - d), ready: Number(formatUnits(ready, 6)) };
    }
    setMine(out);
    setHeld(Number(formatUnits(await reader.readContract({ address: env.usdg!, abi: erc20, functionName: "balanceOf", args: [who] }).catch(() => 0n), 6)));
  }
  useEffect(() => void loadLive(), []);
  useEffect(() => void loadMine(), [address, open]);

  const total = Object.values(mine).reduce((n, m) => n + m.value, 0);
  const earned = Object.values(mine).reduce((n, m) => n + m.interest, 0);

  return (
    <>
      {!open && (
        <p className="earn-note">
          <b>Deposits aren't open yet.</b> The rates below are live from the chain. The contract that will hold deposits is written and being tested with our own money first.
        </p>
      )}
      {open && total > 0 && (
        <div className="earn-sum">
          <div>
            <span>In vEarn</span>
            <b>{money(total)}</b>
          </div>
          <div>
            <span>Interest so far</span>
            <b className="up">{money(earned)}</b>
          </div>
        </div>
      )}
      <div className="earn-tiers">
        {EARN_TIERS.map((t) => {
          const l = live?.find((x) => x.id === t.id), m = mine[t.id];
          const room = l?.capUsd != null && l.inUsd != null ? Math.max(0, l.capUsd - l.inUsd) : null;
          return (
            <article key={t.key} className="earn-tier" style={{ "--c": t.color } as React.CSSProperties}>
              <header>
                <h3>{t.name}</h3>
                <div className="earn-rate">
                  <b>{rate(l?.ratePct)}</b>
                  <span>{l?.ratePct == null ? "rate shows after a few hours of tracking" : l.rateDays && l.rateDays < 1 ? `a year, from the last ${Math.round(l.rateDays * 24)} hours` : `a year, from the last ${l?.rateDays && l.rateDays < 6.95 ? Math.round(l.rateDays * 10) / 10 : 7} days`}</span>
                </div>
              </header>
              <p>{t.what}</p>
              <dl>
                <div>
                  <dt>In the vault</dt>
                  <dd>{l?.vaultUsd != null ? money(l.vaultUsd) : "…"}</dd>
                </div>
                <div>
                  <dt>Unlent right now</dt>
                  <dd>{l?.idleUsd != null ? money(l.idleUsd) : "…"}</dd>
                </div>
                <div>
                  <dt>$1,000 earns about</dt>
                  <dd>{l?.ratePct != null ? `${money(monthly(1000, l.ratePct))} a month` : "…"}</dd>
                </div>
              </dl>
              <p className="earn-risk">{t.risk}</p>
              {m && m.value > 0 && (
                <div className="earn-mine">
                  <span>
                    Yours: <b>{money(m.value)}</b>, of which <b className="up">{money(m.interest)}</b> is interest
                  </span>
                </div>
              )}
              <div className="earn-do">
                <button className="pill" disabled={!open || !address || l?.taking === false || room === 0} onClick={() => setWhat({ tier: t, mode: "in" })}>
                  {!open ? "Deposits open soon" : !address ? "Connect a wallet to deposit" : room === 0 ? "This tier is full" : "Deposit USDG"}
                </button>
                {m && m.value > 0 && (
                  <button className="pill ghost" onClick={() => setWhat({ tier: t, mode: "out" })}>
                    Withdraw
                  </button>
                )}
              </div>
              {open && room != null && <small>{money(room)} of room left in this tier.</small>}
            </article>
          );
        })}
      </div>
      <p className="earn-fine">
        Rates move every day and aren't promised. They're worked out from how much each vault's shares grew over the last seven days. Your USDG goes into the vault named on each tier, through a Velvet contract that keeps your shares in your name. Velvet can't move or freeze them.
      </p>
      {what && <Move tier={what.tier} mode={what.mode} mine={mine[what.tier.id]} held={held} who={address as `0x${string}`} onClose={() => setWhat(null)} onDone={() => (void loadMine(), void loadLive())} />}
    </>
  );
}

// One window for money going in or coming out of a tier.
function Move({ tier, mode, mine, held, who, onClose, onDone }: { tier: EarnTier; mode: "in" | "out"; mine?: Mine; held: number | null; who: `0x${string}`; onClose: () => void; onDone: () => void }) {
  const [text, setText] = useState("");
  const [step, setStep] = useState<"idle" | "working" | "done">("idle");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [agree, setAgree] = useState(false);
  useModal(() => step !== "working" && onClose());
  const amount = Number(text) || 0;
  const most = mode === "in" ? (held ?? 0) : (mine?.value ?? 0);
  const all = mode === "out" && mine != null && amount >= mine.value - 0.000001;
  const waits = mode === "out" && mine != null && amount > mine.ready + 0.000001;

  async function go() {
    setError("");
    const eth = chosenWallet() as Parameters<typeof custom>[0] | undefined;
    if (!eth) return setError("No wallet found. Open this page in a browser with a wallet installed.");
    setStep("working");
    try {
      const chain = chainOf();
      const wallet = createWalletClient({ chain, transport: custom(eth) });
      const reader = createPublicClient({ chain, transport: http(env.rpc) });
      const [account] = await wallet.requestAddresses();
      if (account.toLowerCase() !== who.toLowerCase()) throw new Error(`Your wallet is on ${account.slice(0, 6)}…${account.slice(-4)}, but this page is showing ${who.slice(0, 6)}…${who.slice(-4)}. Switch accounts in your wallet and try again.`);
      try {
        await wallet.switchChain({ id: chain.id });
      } catch {
        await wallet.addChain({ chain });
      }
      const earn = EARN_ADDRESS as `0x${string}`, id = BigInt(tier.id), raw = parseUnits(amount.toFixed(6), 6);
      if ((await reader.getBalance({ address: account })) === 0n) throw new Error(`This wallet has no ETH on ${env.chainName} to pay the network fee. Send it a little ETH and try again.`);
      if (mode === "in") {
        const have = await reader.readContract({ address: env.usdg!, abi: erc20, functionName: "balanceOf", args: [account] });
        if (have < raw) throw new Error(`This wallet holds $${formatUnits(have, 6)} of USDG, and you asked to deposit $${amount.toFixed(2)}.`);
        const allowed = await reader.readContract({ address: env.usdg!, abi: erc20, functionName: "allowance", args: [account, earn] });
        if (allowed < raw) {
          setNote("Step 1 of 2: allow vEarn to take exactly this deposit.");
          await reader.waitForTransactionReceipt({ hash: await wallet.writeContract({ account, address: env.usdg!, abi: erc20, functionName: "approve", args: [earn, raw] }) });
        }
        setNote("Confirm the deposit in your wallet.");
        // Tried out first, so a deposit that would fail never asks for a signature.
        await reader.simulateContract({ account, address: earn, abi: earnAbi, functionName: "deposit", args: [id, raw] });
        await reader.waitForTransactionReceipt({ hash: await wallet.writeContract({ account, address: earn, abi: earnAbi, functionName: "deposit", args: [id, raw] }) });
        setNote(`Deposited $${amount.toFixed(2)} into ${tier.name}. It starts earning now.`);
      } else {
        setNote("Confirm the withdrawal in your wallet.");
        let hash: `0x${string}`;
        if (all) {
          await reader.simulateContract({ account, address: earn, abi: earnAbi, functionName: "withdrawAll", args: [id, account] });
          hash = await wallet.writeContract({ account, address: earn, abi: earnAbi, functionName: "withdrawAll", args: [id, account] });
        } else {
          await reader.simulateContract({ account, address: earn, abi: earnAbi, functionName: "withdraw", args: [id, raw, account] });
          hash = await wallet.writeContract({ account, address: earn, abi: earnAbi, functionName: "withdraw", args: [id, raw, account] });
        }
        await reader.waitForTransactionReceipt({ hash });
        setNote(`Withdrew ${all ? "everything" : `$${amount.toFixed(2)}`} from ${tier.name} to your wallet.`);
      }
      onDone();
      setStep("done");
    } catch (e) {
      const long = e instanceof Error ? e.message : "";
      const msg = long.split("\n")[0] || "That didn't go through.";
      setError(
        /rejected|denied/i.test(long) ? "You cancelled the request in your wallet. Nothing moved."
          : /OverCap/.test(long) ? "This tier doesn't have room for that much right now. Try a smaller amount."
            : /Closed/.test(long) ? "This tier isn't taking new deposits right now."
              : mode === "out" && /revert|transfer/i.test(long) ? "The vault doesn't have that much USDG unlent right now. Withdraw a smaller amount, or try again once borrowers repay."
                : msg,
      );
      setStep("idle");
    }
  }

  return (
    <div className="dash-modal">
      <div className="veil" role="dialog" aria-modal="true" aria-label={mode === "in" ? `Deposit into ${tier.name}` : `Withdraw from ${tier.name}`} onClick={(e) => e.target === e.currentTarget && step !== "working" && onClose()}>
        <div className="box modal earn-move">
          <div className="box-head">
            <h2>{mode === "in" ? `Deposit into ${tier.name}` : `Withdraw from ${tier.name}`}</h2>
          </div>
          <div className="body">
            {step === "done" ? (
              <>
                <p className="ok">{note}</p>
                <button className="btn" onClick={onClose}>
                  Done
                </button>
              </>
            ) : (
              <>
                <label className="earn-amount">
                  <span>$</span>
                  <input autoFocus inputMode="decimal" placeholder="0.00" value={text} disabled={step === "working"} onChange={(e) => setText(e.target.value.replace(/[^0-9.]/g, ""))} />
                  <button type="button" onClick={() => setText(String(Math.floor(most * 1e6) / 1e6))}>
                    {mode === "in" ? "All my USDG" : "Everything"}
                  </button>
                </label>
                <p>{mode === "in" ? `Your wallet holds ${held == null ? "…" : money(held)} of USDG.` : `You have ${money(mine?.value ?? 0)} here. The vault can pay out at least ${money(mine?.ready ?? 0)} right now.`}</p>
                {mode === "in" && (
                  <label className="earn-agree">
                    <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                    <span>{tier.risk} I understand I can get back less than I put in.</span>
                  </label>
                )}
                {waits && <p className="err">That's more than the vault has unlent right now, so this may not go through yet.</p>}
                {note && <p>{note}</p>}
                {error && <p className="err">{error}</p>}
                <button className="btn" style={{ marginTop: 14 }} disabled={step === "working" || amount <= 0 || amount > most + 0.000001 || (mode === "in" && !agree)} onClick={() => void go()}>
                  {step === "working" ? "Check your wallet" : mode === "in" ? `Deposit $${amount.toFixed(2)}` : all ? "Withdraw everything" : `Withdraw $${amount.toFixed(2)}`}
                </button>
                <button className="ghost" disabled={step === "working"} onClick={onClose}>
                  Not now
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
