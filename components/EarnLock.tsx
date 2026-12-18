"use client";

import { useState } from "react";

// What the public sees at /earn for now.
export function EarnLock() {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function go(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await fetch("/api/earn/unlock", { method: "POST", body: JSON.stringify({ password }) }).catch(() => null);
    if (r?.ok) return window.location.reload();
    setError((await r?.json().catch(() => null))?.error ?? "Couldn't check that just now. Try again.");
    setBusy(false);
  }
  return (
    <form className="empty earn-lock" onSubmit={go}>
      <h3>vEarn is being built</h3>
      <p>It isn't open yet. If you've been given a password, enter it here.</p>
      <input type="password" autoComplete="off" aria-label="Password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <button className="pill" disabled={busy || !password}>
        {busy ? "Checking" : "Unlock"}
      </button>
      {error && <p className="err">{error}</p>}
    </form>
  );
}
