"use client";

import { useEffect, useState } from "react";

type Eth = { request(args: { method: string }): Promise<unknown>; on?(event: string, cb: (accounts: string[]) => void): void };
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

// The page where a customer's rentals will live.
export function Machines() {
  const { address, connect, error } = useWallet();
  return (
    <section className="market">
      <div className="head">
        <div>
          <h2>My machines</h2>
          <p>Everything you're renting, with the time left and the link to open it.</p>
        </div>
        {address && <span className="live">{short(address)}</span>}
      </div>
      <div className="empty">
        {address ? (
          <>
            <h3>No machines yet</h3>
            <p>When you rent a GPU it shows up here with its link, the time left, and buttons to stop it or add more time.</p>
            <a className="pill" href="/market">
              Browse GPUs
            </a>
          </>
        ) : (
          <>
            <h3>Connect your wallet</h3>
            <p>Your machines are tied to the wallet you paid with. Connect it to see them.</p>
            <button className="pill" onClick={connect}>
              Connect wallet
            </button>
            {error && <p className="err">{error}</p>}
          </>
        )}
      </div>
    </section>
  );
}
