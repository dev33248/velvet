"use client";

import { useEffect, useState } from "react";
import { SETUPS, type SetupId } from "@/lib/catalog";

type Eth = { request(args: { method: string; params?: unknown[] }): Promise<unknown>; on?(event: string, cb: (accounts: string[]) => void): void };
const eth = () => (typeof window === "undefined" ? undefined : (window as unknown as { ethereum?: Eth }).ethereum);

// Reads the connected wallet without prompting, and connects on request.
export function useWallet() {
  const [address, setAddress] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const e = eth();
    if (!e) return;
    e.request({ method: "eth_accounts" })
      .then((a) => setAddress((a as string[])[0] ?? null))
      .catch(() => {});
    e.on?.("accountsChanged", (a) => setAddress(a[0] ?? null));
  }, []);

  async function connect() {
    const e = eth();
    if (!e) return setError("No wallet found. Open this page in a browser with a wallet installed.");
    try {
      const a = (await e.request({ method: "eth_requestAccounts" })) as string[];
      setAddress(a[0] ?? null);
      setError("");
    } catch {
      setError("You cancelled the request in your wallet.");
    }
  }

  return { address, connect, error };
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export function WalletButton() {
  const { address, connect } = useWallet();
  return address ? (
    <a className="wallet" href="/machines">
      {short(address)}
    </a>
  ) : (
    <button className="wallet" onClick={connect}>
      Connect wallet
    </button>
  );
}

type Machine = { id: string; gpu: string; count: number; setup: string; usdPerHour: number; status: string; startedAt: string | null; url: string | null; access: string | null; note: string | null; spentUsd: number };
type Account = { wallet: string; balanceUsd: number; machines: Machine[] };

// The signed-in account for the connected wallet: balance, machines, sign-in.
export function useAccount() {
  const { address, connect, error } = useWallet();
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

  // If a session already exists for this wallet, show the account straight away.
  useEffect(() => {
    setAcct(null);
    if (address) load();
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

  return { address, connect, error, acct, note, setNote, busy, setBusy, load, signIn };
}

// The page where a customer's balance and rentals live.
export function Machines() {
  const { address, connect, error, acct, note, setNote, busy, setBusy, load, signIn } = useAccount();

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

      {!address && (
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
                {m.status === "starting" && <span className="mnote">{m.note ?? "Placing your order."} You aren't charged until it's up.</span>}
                {m.status === "running" && m.access && <span className="mnote">{m.access}</span>}
                {(m.status === "stopped" || m.status === "failed") && m.note && <span className="mnote">{m.note}</span>}
              </div>
              <em className={m.status === "running" ? "" : "off"}>{m.status}</em>
              <div>{m.status === "running" && m.url && <a href={m.url} target="_blank" rel="noreferrer">Open</a>}</div>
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
