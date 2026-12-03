"use client";

import { useEffect, useRef, useState } from "react";
import type { Recommendation } from "@/lib/sizing";
import { PayModal } from "./PayModal";

type Item = { who: "you" | "bot"; text: string; rec?: Recommendation };

const STARTERS = [
  "Run a 70B chat model for 3 hours",
  "Make images with Flux tonight",
  "A Jupyter notebook with a GPU for a day",
];

export function Chat() {
  const [items, setItems] = useState<Item[]>([
    { who: "bot", text: "Hi, I'm Velvet. Tell me what you want to run and for how long, and I'll pick the GPU and price it." },
  ]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [paying, setPaying] = useState<Recommendation | null>(null);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [items, busy]);

  async function send(message: string) {
    const m = message.trim();
    if (!m || busy) return;
    setText("");
    setBusy(true);
    setItems((x) => [...x, { who: "you", text: m }]);
    try {
      const res = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: m }) });
      const data = await res.json();
      setItems((x) => [...x, { who: "bot", text: data.reply ?? "Something went wrong. Try again.", rec: data.recommendation }]);
    } catch {
      setItems((x) => [...x, { who: "bot", text: "I couldn't reach the server. Check your connection and try again." }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="win" aria-label="Chat with Velvet">
      <div className="win-bar">
        velvet.exe
        <i aria-hidden="true">
          <em />
          <em />
          <em />
        </i>
      </div>
      <div className="log" ref={log} aria-live="polite">
        {items.map((it, i) => (
          <div key={i} style={{ display: "contents" }}>
            <div className={`msg ${it.who}`}>{it.text}</div>
            {it.rec && <Card rec={it.rec} onPay={() => setPaying(it.rec!)} />}
          </div>
        ))}
        {busy && <div className="msg bot">finding a GPU . . .</div>}
      </div>
      {items.length === 1 && (
        <div className="chips">
          {STARTERS.map((s) => (
            <button key={s} onClick={() => send(s)}>
              {s}
            </button>
          ))}
        </div>
      )}
      <form
        className="ask"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <label htmlFor="ask">C:\ &gt;</label>
        <input id="ask" value={text} onChange={(e) => setText(e.target.value)} placeholder="what do you want to run?" autoComplete="off" maxLength={1000} />
        <button type="submit" disabled={busy || !text.trim()}>
          Send
        </button>
      </form>
      {paying && <PayModal rec={paying} onClose={() => setPaying(null)} />}
    </section>
  );
}

function Card({ rec, onPay }: { rec: Recommendation; onPay: () => void }) {
  return (
    <div className="card">
      <h3>
        {rec.count > 1 ? `${rec.count} x ` : ""}
        {rec.gpu.name}
      </h3>
      <dl>
        <dt>Setup</dt>
        <dd>{rec.setup.name}</dd>
        <dt>GPU memory</dt>
        <dd>{rec.gpu.memoryGb * rec.count} GB</dd>
        <dt>Time</dt>
        <dd>
          {rec.hours} {rec.hours === 1 ? "hour" : "hours"}
        </dd>
        <dt>Rate</dt>
        <dd>${rec.usdPerHour.toFixed(2)} an hour</dd>
      </dl>
      <div className="total">${rec.totalUsd.toFixed(2)}</div>
      {rec.notes.map((n) => (
        <small key={n}>{n}</small>
      ))}
      <small>Estimate from live market prices. The final price is confirmed when you pay.</small>
      <button className="btn" onClick={onPay}>
        Pay with USDG
      </button>
    </div>
  );
}
