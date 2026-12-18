"use client";

import { useAccount } from "./Wallet";

// Pages that belong to an account show this until a wallet is connected and signed in.
export function Gate({ children }: { children: React.ReactNode }) {
  const a = useAccount();
  if (a.acct) return <>{children}</>;
  if (!a.address)
    return a.ready ? (
      <div className="empty">
        <h3>Connect your wallet</h3>
        <p>This page is tied to your wallet. Connect it to carry on.</p>
        <button className="pill" onClick={a.connect}>
          Connect wallet
        </button>
        {a.error && <p className="err">{a.error}</p>}
      </div>
    ) : null;
  return (
    <div className="empty">
      <h3>Sign in</h3>
      <p>Sign a short message to prove this wallet is yours. It costs nothing and moves no funds.</p>
      <button className="pill" disabled={a.busy} onClick={a.signIn}>
        {a.busy ? "Check your wallet" : "Sign in"}
      </button>
      {a.note && <p className="err">{a.note}</p>}
    </div>
  );
}
