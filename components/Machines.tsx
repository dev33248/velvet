"use client";

import { useEffect, useState } from "react";
import { SETUPS, type SetupId } from "@/lib/catalog";
import { PayModal } from "./PayModal";
import { short, useAccount, useModal, type Machine } from "./Wallet";

const TOPUPS = [1, 5, 10, 25, 50];
const setupName = (m: Machine) => SETUPS[m.setup as SetupId]?.name ?? m.setup;
const title = (m: Machine) => `${m.count > 1 ? `${m.count} x ` : ""}${m.gpu}`;

function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

// How long something lasts, in plain words.
function span(seconds: number) {
  if (seconds < 90) return `${Math.max(1, Math.round(seconds))} seconds`;
  if (seconds < 5400) return `${Math.round(seconds / 60)} minutes`;
  if (seconds < 172800) return `${Math.round(seconds / 360) / 10} hours`;
  return `${Math.round(seconds / 86400)} days`;
}

// A clock that ticks once a second while something is running.
function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

// Draws a receipt image for a finished rental and saves it, ready to post.
async function shareCard(m: Machine, seconds: number) {
  const W = 1200;
  const H = 630;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  await Promise.all([document.fonts.load('120px "VT323"'), document.fonts.load('600 30px "Sora"')]).catch(() => null);
  const bars = ["#c9c9c9", "#e6e619", "#19e0e6", "#2ee02e", "#e619d2", "#e62222", "#2222d6"];
  bars.forEach((col, i) => {
    g.fillStyle = col;
    g.fillRect((i * W) / 7, 0, W / 7 + 1, H);
  });
  g.fillStyle = "#0d0e20";
  g.fillRect(78, 78, W - 140, H - 140);
  g.fillStyle = "#fff";
  g.fillRect(62, 62, W - 140, H - 140);
  g.lineWidth = 6;
  g.strokeStyle = "#0d0e20";
  g.strokeRect(62, 62, W - 140, H - 140);
  g.fillStyle = "#0d0e20";
  g.font = '600 30px "Sora", sans-serif';
  g.fillText(`I rented ${m.count > 1 ? `${m.count} x ` : "an "}${m.gpu} on Velvet`, 110, 150);
  g.font = '170px "VT323", monospace';
  g.fillText(`$${m.spentUsd.toFixed(4)}`, 104, 330);
  g.font = '84px "VT323", monospace';
  g.fillText(`for ${span(seconds)}`, 108, 420);
  g.font = '500 28px "Sora", sans-serif';
  g.fillStyle = "#55566a";
  g.fillText("Billed by the second. No minimum.", 110, 478);
  g.fillStyle = "#0d0e20";
  g.font = '700 30px "Sora", sans-serif';
  g.fillText("velvet.computer", 110, 528);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
  if (!blob) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "velvet-receipt.png";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

function Running({ m, now, left, busy, onStop }: { m: Machine; now: number; left: number; busy: boolean; onStop: () => void }) {
  const [copied, setCopied] = useState(false);
  const ran = m.startedAt ? (now - new Date(m.startedAt).getTime()) / 1000 : 0;
  const spent = Math.max(m.spentUsd, (ran * m.usdPerHour) / 3600);
  return (
    <article className="mcard run">
      <header>
        <div>
          <h3>{title(m)}</h3>
          <span>{setupName(m)}</span>
        </div>
        <em>Running</em>
      </header>
      <div className="meter3">
        <div>
          <b>{clock(ran)}</b>
          <span>running</span>
        </div>
        <div>
          <b className="cost">${spent.toFixed(4)}</b>
          <span>charged so far at ${m.usdPerHour.toFixed(2)} an hour</span>
        </div>
        <div>
          <b>{left > 0 ? span(left) : "0"}</b>
          <span>of credit left at this rate</span>
        </div>
      </div>
      {m.url && (
        <div className="use">
          <a className="pill" href={m.url} target="_blank" rel="noreferrer">
            Open {setupName(m)}
          </a>
          <button
            className="pill ghost"
            onClick={() => navigator.clipboard.writeText(m.url!).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1600)))}
          >
            {copied ? "Copied" : "Copy link"}
          </button>
          <button className="stop" disabled={busy} onClick={onStop}>
            Stop
          </button>
        </div>
      )}
      <ul className="tips">
        {m.access && <li>{m.access}</li>}
        {m.setup === "jupyter" && <li>First thing to try: open a Terminal in Jupyter and run nvidia-smi to see your card.</li>}
        <li>Files on the machine are deleted when it stops. Download what you want to keep.</li>
      </ul>
    </article>
  );
}

function Starting({ m, now, busy, onStop }: { m: Machine; now: number; busy: boolean; onStop: () => void }) {
  const [since] = useState(() => Date.now());
  return (
    <article className="mcard wait">
      <header>
        <div>
          <h3>{title(m)}</h3>
          <span>
            {setupName(m)}. ${m.usdPerHour.toFixed(2)} an hour once it's up.
          </span>
        </div>
        <em className="off">Starting up</em>
      </header>
      <p className="mnote">
        <i className="spin" /> {m.note ?? "Placing your order."}
      </p>
      <div className="use">
        <span className="quiet">Waiting {span((now - since) / 1000)}. You aren't charged until it's up.</span>
        <button className="stop" disabled={busy} onClick={onStop}>
          Cancel
        </button>
      </div>
    </article>
  );
}

// The page where a customer's balance and rentals live.
export function Machines() {
  const { address, connect, error, ready, acct, note, setNote, busy, setBusy, load, signIn } = useAccount();
  const [topup, setTopup] = useState<number | null>(null);
  useModal(() => setTopup(null), topup !== null);
  const [amount, setAmount] = useState(5);
  const [paying, setPaying] = useState(false);

  const machines = acct?.machines ?? [];
  const live = machines.filter((m) => m.status === "running" || m.status === "starting");
  const past = machines.filter((m) => m.status !== "running" && m.status !== "starting");
  const now = useNow(live.length > 0);

  // While a machine is starting, keep nudging it forward and refresh the list.
  const starting = live.filter((m) => m.status === "starting").map((m) => m.id).join(",");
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

  // Refresh a running machine's numbers from the server every half minute.
  const running = live.filter((m) => m.status === "running");
  useEffect(() => {
    if (!running.length) return;
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [running.length]);

  async function stopMachine(id: string) {
    setBusy(true);
    const r = await fetch("/api/machines", { method: "POST", body: JSON.stringify({ stop: id }) });
    if (!r.ok) setNote((await r.json().catch(() => ({}))).error ?? "That machine couldn't be stopped.");
    await load();
    setBusy(false);
  }

  // Credit drains at the combined rate of everything running.
  const burn = running.reduce((n, m) => n + m.usdPerHour, 0);
  const spentLive = running.reduce((n, m) => n + Math.max(0, ((now - new Date(m.startedAt ?? now).getTime()) / 1000) * (m.usdPerHour / 3600) - m.spentUsd), 0);
  const credit = Math.max(0, (acct?.balanceUsd ?? 0) - spentLive);
  const left = burn > 0 ? (credit / burn) * 3600 : 0;

  if (paying && topup === null)
    return <PayModal amountUsd={amount} payer={acct?.wallet} onClose={() => setPaying(false)} onPaid={load} />;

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
            <b>${credit.toFixed(credit < 10 ? 4 : 2)}</b>
            <button onClick={() => setTopup(amount)}>Add credit</button>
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

      {acct && machines.length === 0 && (
        <div className="empty">
          <h3>No machines yet</h3>
          <p>When you rent a GPU it shows up here with its link, a live meter, and a button to stop it.</p>
          <a className="pill" href="/market">
            Browse GPUs
          </a>
        </div>
      )}

      {live.length > 0 && (
        <div className="mcards">
          {live.map((m) =>
            m.status === "running" ? (
              <Running key={m.id} m={m} now={now} left={left} busy={busy} onStop={() => stopMachine(m.id)} />
            ) : (
              <Starting key={m.id} m={m} now={now} busy={busy} onStop={() => stopMachine(m.id)} />
            ),
          )}
        </div>
      )}

      {acct && machines.length > 0 && live.length === 0 && (
        <div className="empty slim">
          <p>Nothing is running right now.</p>
          <a className="pill" href="/market">
            Rent a GPU
          </a>
        </div>
      )}

      {past.length > 0 && (
        <>
          <h3 className="sub">Earlier</h3>
          <ul className="past">
            {past.map((m) => {
              const secs = m.startedAt && m.stoppedAt ? (new Date(m.stoppedAt).getTime() - new Date(m.startedAt).getTime()) / 1000 : 0;
              const charged = m.spentUsd > 0;
              return (
                <li key={m.id}>
                  <div>
                    <b>{title(m)}</b>
                    <span>
                      {setupName(m)}.{" "}
                      {charged ? `Ran ${span(secs)}, charged $${m.spentUsd.toFixed(4)}.` : m.note ?? "Stopped before it started. Not charged."}
                    </span>
                  </div>
                  <em className={charged ? "done" : "off"}>{charged ? "Finished" : "Cancelled, not charged"}</em>
                  {charged ? (
                    <button className="link" onClick={() => shareCard(m, secs)}>
                      Save receipt
                    </button>
                  ) : (
                    <span />
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {topup !== null && (
        <div className="veil" role="dialog" aria-modal="true" aria-label="Add credit" onClick={(e) => e.target === e.currentTarget && setTopup(null)}>
          <div className="box modal">
            <div className="box-head">
              <h2>Add credit</h2>
            </div>
            <div className="body">
              <p>Credit works on any GPU and is spent by the second. What you don't use stays in your account.</p>
              <div className="opts">
                {TOPUPS.map((b) => (
                  <button key={b} aria-pressed={amount === b} onClick={() => setAmount(b)}>
                    ${b}
                  </button>
                ))}
                <input
                  type="number"
                  min={1}
                  max={5000}
                  placeholder="Other"
                  aria-label="A different amount in dollars"
                  value={TOPUPS.includes(amount) ? "" : amount}
                  onChange={(e) => setAmount(Math.min(5000, Math.max(0, Math.round(Number(e.target.value) || 0))))}
                />
              </div>
              <button className="btn" style={{ marginTop: 16 }} disabled={amount <= 0} onClick={() => (setTopup(null), setPaying(true))}>
                Add ${amount.toFixed(2)} in USDG
              </button>
              <button className="ghost" onClick={() => setTopup(null)}>
                Not now
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
