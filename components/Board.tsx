"use client";

import { useEffect, useState } from "react";

type Stats = { running: number; rentals: number; rentalsToday: number; wallets: number; secondsSold: number; shortestSeconds: number; topModel: string | null; cardsFree: number; cheapestUsdPerHour: number | null; at: string };
type Status = { ok: boolean; market: { ok: boolean; cards: number; free: number }; database: boolean; billing: { ok: boolean; lastRun: string | null }; starts: { ok: number; failed: number }; at: string };

const n = (x: number) => x.toLocaleString("en-US");
function long(seconds: number): string {
  if (seconds < 120) return `${n(Math.round(seconds))} seconds`;
  if (seconds < 7200) return `${n(Math.round(seconds / 60))} minutes`;
  return `${n(Math.round(seconds / 360) / 10)} hours`;
}
function ago(iso: string | null): string {
  if (!iso) return "never";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  return s < 90 ? "under a minute ago" : s < 5400 ? `${Math.round(s / 60)} minutes ago` : `${Math.round(s / 3600)} hours ago`;
}

function useFeed<T>(path: string, every: number): { data: T | null; down: boolean } {
  const [data, setData] = useState<T | null>(null);
  const [down, setDown] = useState(false);
  useEffect(() => {
    let on = true;
    const load = () =>
      fetch(path, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d) => on && (setData(d), setDown(false)))
        .catch(() => on && setDown(true));
    load();
    const t = setInterval(load, every);
    return () => {
      on = false;
      clearInterval(t);
    };
  }, [path, every]);
  return { data, down };
}

// Velvet in numbers, counted from real rentals and refreshed while you watch.
export function Board() {
  const { data: s, down } = useFeed<Stats>("/api/stats", 15_000);
  const rows: [string, string, string][] = s
    ? [
        ["Running right now", n(s.running), s.running === 1 ? "machine being billed this second" : "machines being billed this second"],
        ["GPU time sold", long(s.secondsSold), `${n(Math.round(s.secondsSold))} seconds, each one billed on its own`],
        ["Rentals so far", n(s.rentals), `${n(s.rentalsToday)} in the last 24 hours, from ${n(s.wallets)} ${s.wallets === 1 ? "wallet" : "wallets"}`],
        ["Shortest rental", s.shortestSeconds ? long(s.shortestSeconds) : "None yet", "started, used, stopped and paid for"],
        ["Cards free to rent", n(s.cardsFree), s.cheapestUsdPerHour ? `from $${s.cheapestUsdPerHour.toFixed(2)} an hour` : "the market can't be reached right now"],
      ]
    : [];
  return (
    <section className="market">
      <div className="head">
        <div>
          <h2>Live</h2>
          <p>Velvet in numbers. Counted from real rentals and refreshed every 15 seconds.</p>
        </div>
        <a className="pill" href="/market">
          Rent a GPU
        </a>
      </div>
      {down && !s && <p className="quiet">The numbers can't be read right now. Try again in a moment.</p>}
      {!s && !down && <p className="quiet">Counting.</p>}
      {s && (
        <ul className="board">
          {rows.map(([label, value, note]) => (
            <li key={label}>
              <span>{label}</span>
              <b>{value}</b>
              <em>{note}</em>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// Whether each part of Velvet is working right now.
export function StatusBoard() {
  const { data: s, down } = useFeed<Status>("/api/status", 30_000);
  const total = s ? s.starts.ok + s.starts.failed : 0;
  const rows: [string, boolean | null, string][] = s
    ? [
        ["GPU market", s.market.ok, s.market.ok ? `${s.market.cards} kinds of card on offer, ${n(s.market.free)} free` : "No cards can be read from the market"],
        ["Accounts and credit", s.database, s.database ? "Balances and machines are readable" : "The database can't be reached"],
        ["Per-second billing", s.billing.ok, `Last billing run ${ago(s.billing.lastRun)}`],
        // With only a handful of rentals the share that started says little, so it is shown without a verdict.
        ["Machine starts, last 30 days", total < 10 ? null : s.starts.ok / total >= 0.5, total ? `${s.starts.ok} of ${total} started. A start that fails costs nothing.` : "No rentals in the last 30 days"],
      ]
    : [];
  return (
    <section className="market">
      <div className="head">
        <div>
          <h2>{!s ? "Status" : s.ok ? "All systems working" : "Something needs attention"}</h2>
          <p>Checked live, every time this page loads and every 30 seconds after.</p>
        </div>
      </div>
      {down && !s && <p className="quiet">The status check itself can't be reached right now.</p>}
      {!s && !down && <p className="quiet">Checking.</p>}
      {s && (
        <ul className="past status">
          {rows.map(([label, ok, note]) => (
            <li key={label}>
              <div>
                <b>{label}</b>
                <span>{note}</span>
              </div>
              <em className={ok === null ? undefined : ok ? "done" : "bad"}>{ok === null ? "Too few to judge" : ok ? "Working" : "Problem"}</em>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
