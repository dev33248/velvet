"use client";
import { useEffect, useState } from "react";
import { useModal } from "./Wallet";

type Gift = { id: string; sent: boolean; other: string; usd: number; note: string | null; at: string };
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const AMOUNTS = [5, 10, 25];

// Send some of your credit to another wallet. Opened from the side panel.
export function GiftModal({ balanceUsd, running, onClose, onSent }: { balanceUsd: number; running: number; onClose: () => void; onSent: () => void }) {
  const [to, setTo] = useState("");
  const [usd, setUsd] = useState(5);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const [gifts, setGifts] = useState<Gift[]>([]);
  useModal(onClose, true);
  useEffect(() => {
    fetch("/api/gifts").then((r) => (r.ok ? r.json() : null)).then((d) => d && setGifts(d.gifts)).catch(() => {});
  }, []);
  const okTo = /^0x[0-9a-fA-F]{40}$/.test(to.trim());
  const can = okTo && usd >= 1 && usd <= balanceUsd && !busy;

  async function send() {
    setBusy(true);
    setError("");
    const r = await fetch("/api/gifts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ to: to.trim(), usd, note }) }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    setBusy(false);
    if (!r || !r.ok) return setError(d.error || "That didn't go through. Try again in a moment.");
    setDone(`Sent $${usd.toFixed(2)} to ${short(to.trim())}. It's in their account now.`);
    setGifts(d.gifts ?? gifts);
    onSent();
  }

  return (
    <div className="veil" role="dialog" aria-modal="true" aria-label="Send credit" onClick={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="box modal gift">
        <div className="box-head">
          <h2>Send credit</h2>
        </div>
        <div className="body">
          {done ? (
            <>
              <p className="ok">{done}</p>
              <button className="btn" onClick={() => (setDone(null), setTo(""), setNote(""))}>Send another</button>
              <button className="ghost" onClick={onClose}>Done</button>
            </>
          ) : (
            <>
              <p>Give a friend, a teammate or your agent GPU time. It comes out of your credit and lands in theirs at once, even if they've never used Velvet.</p>
              <label className="field">
                <span>Their wallet</span>
                <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="0x…" spellCheck={false} autoComplete="off" aria-invalid={!!to && !okTo} />
              </label>
              <div className="opts">
                {AMOUNTS.map((b) => (
                  <button key={b} aria-pressed={usd === b} disabled={b > balanceUsd} onClick={() => setUsd(b)}>
                    ${b}
                  </button>
                ))}
                <input type="number" min={1} max={5000} placeholder="Other" aria-label="A different amount in dollars" value={AMOUNTS.includes(usd) ? "" : usd} onChange={(e) => setUsd(Math.min(5000, Math.max(0, Math.round((Number(e.target.value) || 0) * 100) / 100)))} />
              </div>
              <label className="field">
                <span>A note, if you like</span>
                <input value={note} maxLength={80} onChange={(e) => setNote(e.target.value)} placeholder="For the render tonight" />
              </label>
              <small>You have ${balanceUsd.toFixed(2)}. Gifts start at $1 and can't be taken back.{running ? " Your running machines bill from what's left." : ""}</small>
              {error && <p className="err">{error}</p>}
              <button className="btn" style={{ marginTop: 14 }} disabled={!can} onClick={() => void send()}>
                {busy ? "Sending" : usd > balanceUsd ? "Not enough credit" : `Send $${usd.toFixed(2)}`}
              </button>
              <button className="ghost" disabled={busy} onClick={onClose}>Not now</button>
            </>
          )}
          {gifts.length > 0 && (
            <ul className="gift-list">
              {gifts.slice(0, 5).map((g) => (
                <li key={g.id}>
                  <span>{g.sent ? `To ${short(g.other)}` : `From ${short(g.other)}`}{g.note ? ` · ${g.note}` : ""}</span>
                  <b className={g.sent ? undefined : "in"}>{g.sent ? "−" : "+"}${g.usd.toFixed(2)}</b>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
