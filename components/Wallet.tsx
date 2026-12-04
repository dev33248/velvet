"use client";

import { useEffect, useState } from "react";
import { SETUPS, type SetupId } from "@/lib/catalog";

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
  if (!only) return set({ error: "No wallet found. Open this page in a browser with a wallet installed." });
  return connectWith(only);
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

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

// Shown when more than one wallet is installed, so the visitor picks which to use.
function Picker() {
  if (!state.picking) return null;
  return (
    <div className="veil" style={{ zIndex: 1000 }} role="dialog" aria-modal="true" aria-label="Choose a wallet" onClick={(e) => e.target === e.currentTarget && set({ picking: false })}>
      <div className="box modal">
        <div className="box-head">
          <h2>Choose a wallet</h2>
        </div>
        <div className="body">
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
        </div>
      </div>
    </div>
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

type Machine = { id: string; gpu: string; count: number; setup: string; usdPerHour: number; status: string; startedAt: string | null; url: string | null; access: string | null; note: string | null; spentUsd: number };
type Account = { wallet: string; balanceUsd: number; machines: Machine[] };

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

// The page where a customer's balance and rentals live.
export function Machines() {
  const { address, connect, error, ready, acct, note, setNote, busy, setBusy, load, signIn } = useAccount();

  // While a machine is starting, keep nudging it forward and refresh the list.
  const starting = (acct?.machines ?? []).filter((m) => m.status === "starting").map((m) => m.id).join(",");
  useEffect(() => {
    if (!starting) return;
    let on = true;
    const tick = async () => {
      for (const id of starting.split(",")) await fetch("/api/machines", { method: "POST", body: JSON.stringify({ advance: id }) }).catch(() => null);
      if (on) await load();
    };
    const t = setInterval(tick, 7000);
    tick();
    return () => {
      on = false;
      clearInterval(t);
    };
  }, [starting]);

  async function stopMachine(id: string) {
    setBusy(true);
    const r = await fetch("/api/machines", { method: "POST", body: JSON.stringify({ stop: id }) });
    if (!r.ok) setNote((await r.json().catch(() => ({}))).error ?? "That machine couldn't be stopped.");
    await load();
    setBusy(false);
  }

  return (
    <section className="market">
      <div className="head">
        <div>
          <h2>My machines</h2>
          <p>Everything you're renting, what it has cost so far, and your credit.</p>
        </div>
        {acct && (
          <div className="credit">
            <span>Credit</span>
            <b>${acct.balanceUsd.toFixed(2)}</b>
          </div>
        )}
      </div>

      {note && <p className="err">{note}</p>}

      {!address && !acct && ready && (
        <div className="empty">
          <h3>Connect your wallet</h3>
          <p>Your machines are tied to the wallet you paid with. Connect it to see them.</p>
          <button className="pill" onClick={connect}>
            Connect wallet
          </button>
          {error && <p className="err">{error}</p>}
        </div>
      )}

      {address && !acct && (
        <div className="empty">
          <h3>Sign in</h3>
          <p>Sign a short message to prove this wallet is yours. It costs nothing and moves no funds.</p>
          <button className="pill" disabled={busy} onClick={signIn}>
            {busy ? "Check your wallet" : `Sign in as ${short(address)}`}
          </button>
        </div>
      )}

      {acct && acct.machines.length === 0 && (
        <div className="empty">
          <h3>No machines yet</h3>
          <p>When you rent a GPU it shows up here with its link, what it has cost, and a button to stop it.</p>
          <a className="pill" href="/market">
            Browse GPUs
          </a>
        </div>
      )}

      {acct && acct.machines.length > 0 && (
        <ul className="rows">
          {acct.machines.map((m) => (
            <li key={m.id}>
              <div>
                <h3>
                  {m.count > 1 ? `${m.count} x ` : ""}
                  {m.gpu}
                </h3>
                <span>
                  {SETUPS[m.setup as SetupId]?.name ?? m.setup}. ${m.usdPerHour.toFixed(2)} an hour. ${m.spentUsd.toFixed(4)} charged so far.
                </span>
                {m.status === "starting" && (
                  <span className="mnote">
                    <i className="spin" /> {m.note ?? "Placing your order."} You aren't charged until it's up.
                  </span>
                )}
                {(m.status === "stopped" || m.status === "failed") && m.note && <span className="mnote">{m.note}</span>}
                {m.status === "running" && m.url && (
                  <div className="howto">
                    <b>How to use it</b>
                    <a className="pill" href={m.url} target="_blank" rel="noreferrer">
                      Open {SETUPS[m.setup as SetupId]?.name ?? "machine"}
                    </a>
                    <code>{m.url}</code>
                    {m.access && <span>{m.access}</span>}
                    <span>Billing runs by the second until you press Stop.</span>
                  </div>
                )}
              </div>
              <em className={m.status === "running" ? "" : "off"}>{m.status === "starting" ? "starting up" : m.status}</em>
              <div />
              {m.status === "running" || m.status === "starting" ? (
                <button className="pill" disabled={busy} onClick={() => stopMachine(m.id)}>
                  Stop
                </button>
              ) : (
                <span />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
