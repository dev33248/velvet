"use client";

import { useState } from "react";

// A small box that takes an email or wallet address and saves it, so people
// can be told when vRAM opens.
export function Notify() {
  const [value, setValue] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setState("busy");
    try {
      const r = await fetch("/api/notify", { method: "POST", body: JSON.stringify({ contact: value }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? "That couldn't be saved. Try again.");
      setState("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "That couldn't be saved. Try again.");
      setState("idle");
    }
  }

  if (state === "done") return <p className="notify-ok">Saved. We'll tell you when vRAM opens, and nothing else.</p>;
  return (
    <form className="notify" onSubmit={send}>
      <label htmlFor="notify">Email or wallet address</label>
      <input id="notify" value={value} onChange={(e) => setValue(e.target.value)} placeholder="you@example.com or 0x…" autoComplete="email" maxLength={120} />
      <button className="pill" disabled={state === "busy" || value.trim().length < 6}>
        {state === "busy" ? "Saving" : "Tell me when it's live"}
      </button>
      {error && <p className="err">{error}</p>}
    </form>
  );
}
