"use client";

import { useCallback, useEffect, useState } from "react";

interface Ask {
  wallet: string;
  contact: string;
  reason: string;
  created_at: string;
}

// Shown on My machines to admin wallets only: early access requests for
// abliterated models, with approve and decline.
export function EarlyAccess() {
  const [d, setD] = useState<{ admin?: boolean; approved?: number; waiting?: Ask[] }>({});
  const [busy, setBusy] = useState("");
  const [add, setAdd] = useState("");
  const load = useCallback(async () => {
    const r = await fetch("/api/access", { cache: "no-store" }).catch(() => null);
    if (r?.ok) setD(await r.json());
  }, []);
  useEffect(() => void load(), [load]);
  async function decide(wallet: string, yes: boolean) {
    setBusy(wallet);
    await fetch("/api/access", { method: "POST", body: JSON.stringify(yes ? { approve: wallet } : { decline: wallet }) }).catch(() => null);
    await load();
    setBusy("");
    setAdd("");
  }
  if (!d.admin) return null;
  return (
    <>
      <h3 className="sub">Early access requests</h3>
      <p className="quiet allow-lede">
        Abliterated models. {d.approved ?? 0} {d.approved === 1 ? "wallet is" : "wallets are"} in. Only admin wallets see this.
      </p>
      {d.waiting?.length ? (
        <ul className="allow-list">
          {d.waiting.map((w) => (
            <li key={w.wallet}>
              <div className="allow-top">
                <b>{w.contact}</b>
                <em>{new Date(w.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</em>
              </div>
              <span>{w.reason}</span>
              <span>
                <code data-keep>{w.wallet}</code>
              </span>
              <span className="pastact">
                <button className="link" disabled={busy === w.wallet} onClick={() => decide(w.wallet, true)}>
                  Approve
                </button>
                <button className="link" disabled={busy === w.wallet} onClick={() => decide(w.wallet, false)}>
                  Decline
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="quiet">No requests waiting.</p>
      )}
      <div className="saverow" style={{ marginTop: 12 }}>
        <span>Let a wallet in directly</span>
        <input type="text" placeholder="0x..." aria-label="Wallet to let in" value={add} onChange={(e) => setAdd(e.target.value.trim())} />
        <button className="pill ghost" disabled={!/^0x[0-9a-fA-F]{40}$/.test(add) || busy === add} onClick={() => decide(add, true)}>
          Approve
        </button>
      </div>
    </>
  );
}
