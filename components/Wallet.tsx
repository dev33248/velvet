"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Eth = { request(args: { method: string; params?: unknown[] }): Promise<unknown>; on?(event: string, cb: (accounts: string[]) => void): void };
type Found = { name: string; rdns: string; icon: string; provider: Eth };

// One shared wallet state for the whole page, so the header, the order form
// and My machines always agree on which wallet is connected.
const REMEMBER = "velvet_wallet";
const state = { address: null as string | null, error: "", picking: false, wallets: [] as Found[], chosen: undefined as Eth | undefined, ready: false };
const subs = new Set<() => void>();
const set = (p: Partial<typeof state>) => {
  Object.assign(state, p);
  subs.forEach((f) => f());
};
const injected = () => (typeof window === "undefined" ? undefined : (window as unknown as { ethereum?: Eth }).ethereum);
const remembered = () => {
  try {
    return localStorage.getItem(REMEMBER);
  } catch {
    return null;
  }
};

// The wallet this page talks to: the one the visitor picked, else the browser's default.
export const eth = () => state.chosen ?? (state.wallets.length === 1 ? state.wallets[0].provider : injected());

function choose(w: { rdns?: string; provider: Eth }, address: string | null) {
  if (state.chosen !== w.provider) w.provider.on?.("accountsChanged", (a) => state.chosen === w.provider && set({ address: a[0] ?? null }));
  try {
    if (w.rdns) localStorage.setItem(REMEMBER, w.rdns);
  } catch {}
  set({ chosen: w.provider, address, picking: false, error: "" });
}

let started = false;
function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  // Browsers with several wallets installed announce each one this way.
  window.addEventListener("eip6963:announceProvider", (e) => {
    const d = (e as CustomEvent).detail as { info: { name: string; rdns: string; icon: string }; provider: Eth };
    if (!state.wallets.some((w) => w.rdns === d.info.rdns)) set({ wallets: [...state.wallets, { ...d.info, provider: d.provider }] });
  });
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  // Give wallets a moment to announce, then quietly reconnect the one used last
  // time, or any wallet that's already allowed on this site.
  setTimeout(async () => {
    const last = remembered();
    const order = [...state.wallets].sort((x, y) => Number(y.rdns === last) - Number(x.rdns === last));
    const fallback = injected();
    const list: { rdns?: string; provider: Eth }[] = order.length ? order : fallback ? [{ provider: fallback }] : [];
    for (const w of list) {
      const a = (await w.provider.request({ method: "eth_accounts" }).catch(() => [])) as string[];
      if (a[0]) {
        choose(w, a[0]);
        break;
      }
    }
    set({ ready: true });
  }, 450);
}

async function connectWith(w: { rdns?: string; provider: Eth }) {
  try {
    const a = (await w.provider.request({ method: "eth_requestAccounts" })) as string[];
    choose(w, a[0] ?? null);
  } catch {
    set({ picking: false, error: "You cancelled the request in your wallet." });
  }
}

function connect() {
  if (state.chosen) return connectWith({ provider: state.chosen });
  if (state.wallets.length > 1) return set({ picking: true, error: "" });
  const only = state.wallets[0] ?? (injected() ? { provider: injected()! } : null);
  if (!only) return set({ picking: true, error: "" });
  return connectWith(only);
}

// Every pop-up closes on Escape and holds the page still behind it.
export function useModal(onClose: () => void, open = true) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = was;
      window.removeEventListener("keydown", key);
    };
  }, [open]);
}

// Reads the connected wallet without prompting, and connects on request.
export function useWallet() {
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick((n) => n + 1);
    subs.add(f);
    start();
    return () => void subs.delete(f);
  }, []);
  return { address: state.address, connect, error: state.error, ready: state.ready };
}

export const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

// Shown when more than one wallet is installed, so the visitor picks which to use.
// With no wallet in this browser, it offers to reopen the page inside a wallet app.
function Picker() {
  useModal(() => set({ picking: false }), state.picking);
  if (!state.picking || typeof document === "undefined") return null;
  const here = window.location.href;
  const phone = window.matchMedia("(pointer: coarse)").matches;
  const apps: [string, string][] = [
    ["MetaMask", `https://metamask.app.link/dapp/${here.replace(/^https?:\/\//, "")}`],
    ["Coinbase Wallet", `https://go.cb-w.com/dapp?cb_url=${encodeURIComponent(here)}`],
    ["Trust Wallet", `https://link.trustwallet.com/open_url?coin_id=60&url=${encodeURIComponent(here)}`],
  ];
  return createPortal(
    <div className="veil" style={{ zIndex: 1000 }} role="dialog" aria-modal="true" aria-label="Choose a wallet" onClick={(e) => e.target === e.currentTarget && set({ picking: false })}>
      <div className="box modal">
        <div className="box-head">
          <h2>{state.wallets.length ? "Choose a wallet" : phone ? "Open Velvet in your wallet" : "You need a wallet"}</h2>
        </div>
        <div className="body">
          {state.wallets.length ? (
            <>
              <p className="quiet">Velvet remembers your choice on this device.</p>
              <div className="wallets">
                {state.wallets.map((w) => (
                  <button key={w.rdns} onClick={() => connectWith(w)}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={w.icon} alt="" width={28} height={28} />
                    {w.name}
                  </button>
                ))}
              </div>
            </>
          ) : phone ? (
            <>
              <p className="quiet">This browser has no wallet. Open this page inside your wallet app's browser and connect from there.</p>
              <div className="wallets">
                {apps.map(([name, href]) => (
                  <a key={name} href={href}>
                    Open in {name}
                  </a>
                ))}
              </div>
            </>
          ) : (
            <p className="quiet">
              This browser has no wallet. Install one such as{" "}
              <a href="https://metamask.io/download" target="_blank" rel="noreferrer">
                MetaMask
              </a>{" "}
              or{" "}
              <a href="https://rabby.io" target="_blank" rel="noreferrer">
                Rabby
              </a>
              , then reload this page.
            </p>
          )}
          <button className="ghost" onClick={() => set({ picking: false })}>
            Not now
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function WalletButton() {
  const { address, connect } = useWallet();
  return (
    <>
      {address ? (
        <a className="wallet" href="/machines">
          {short(address)}
        </a>
      ) : (
        <button className="wallet" onClick={connect}>
          Connect wallet
        </button>
      )}
      <Picker />
    </>
  );
}

export type Machine = { id: string; label?: string | null; gpu: string; model?: string; memoryGb?: number | null; count: number; setup: string; usdPerHour: number; status: string; startedAt: string | null; stoppedAt: string | null; url: string | null; access: string | null; note: string | null; spentUsd: number; capLabel?: string | null; capAt?: string | null; shareLink?: string | null; location?: string | null; byAgent?: boolean; idleMinutes?: number | null; idleFor?: number | null; gpuUse?: number | null; gpuStats?: GpuReading | null; hfModel?: { repo: string; mode: "chat" | "api" } | null; modelLoad?: { ready: boolean; gotGb: number | null; sizeGb: number | null } | null; saves?: { url: string; folder: string; at: string }[]; saveFolder?: string; stage?: "ordered" | "loading" | null; orderedAt?: string | null; askUsdPerHour?: number | null; shareUntil?: string | null; autoRecover?: boolean; recovered?: boolean; workspace?: { name: string; state: string | null } | null; shareAccess?: boolean; holder?: boolean; again?: { capUsd: number | null; capMinutes: number | null; idleMinutes: number | null; region: string | null; hf: string | null; mode: string | null } | null };
export type GpuReading = { use: number; memUsedMb: number; memTotalMb: number; tempC: number };
export type Account = { wallet: string; team?: { owner: string; name: string }; canSave?: boolean; secretNames?: string[]; workspaces?: { name: string; saved: boolean }[]; waits?: { model: string; memoryGb: number; count: number; gpu: string; createdAt: string; freeAt: string | null }[]; holder?: { tokens: number | null; min: number; off: number; on: boolean }; balanceUsd: number; creditSecondsLeft?: number | null; machines: Machine[] };

// The signed-in account for the connected wallet: balance, machines, sign-in.
export function useAccount() {
  const { address, connect, error, ready } = useWallet();
  const [acct, setAcct] = useState<Account | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    const r = await fetch("/api/account");
    if (r.ok) {
      const j = await r.json();
      // A sign-in left over from another wallet doesn't count: sign it out so
      // this wallet signs in for itself and sees its own credit.
      if (address && j.wallet !== address.toLowerCase()) {
        await fetch("/api/auth", { method: "DELETE" }).catch(() => null);
        setAcct(null);
        return false;
      }
      setAcct(j);
    }
    else if (r.status !== 401) setNote((await r.json().catch(() => ({}))).error ?? "Your account couldn't be loaded.");
    return r.ok;
  }

  // A sign-in lasts a week, so show the account straight away, even before
  // the wallet reconnects. If a different wallet connects, load() signs it out.
  useEffect(() => {
    load();
  }, [address]);

  async function signIn() {
    const e = eth();
    if (!e || !address) return;
    setBusy(true);
    setNote("");
    try {
      const c = await (await fetch("/api/auth", { method: "POST", body: JSON.stringify({ address }) })).json();
      if (!c.message) throw new Error(c.error ?? "Sign-in isn't available right now.");
      const signature = await e.request({ method: "personal_sign", params: [c.message, address] });
      const v = await fetch("/api/auth", { method: "POST", body: JSON.stringify({ address, message: c.message, proof: c.proof, signature }) });
      if (!v.ok) throw new Error((await v.json()).error);
      await load();
    } catch (err) {
      const m = err instanceof Error ? err.message : "";
      setNote(/reject|denied|cancel/i.test(m) ? "You cancelled the request in your wallet." : m || "Sign-in didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return { address, connect, error, ready, acct, note, setNote, busy, setBusy, load, signIn };
}
