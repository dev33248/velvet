"use client";

import { useEffect, useState } from "react";
import { goodFor } from "@/lib/catalog";
import { gpuHours, monthlyVram, monthlyYieldUsd, VRAM_BONUS } from "@/lib/vram";

export type Offer = { model: string; name: string; memoryGb: number; available: number; usdPerHour: number };

// One shared fetch of the live price list for everything on the page.
let cache: Promise<Offer[]> | null = null;
export function useOffers(): { offers: Offer[] | null; failed: boolean } {
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    cache ??= fetch("/api/prices").then((r) => (r.ok ? r.json() : Promise.reject())).then((d) => (d.offers ?? []) as Offer[]);
    cache.then(setOffers).catch(() => {
      cache = null;
      setFailed(true);
    });
  }, []);
  return { offers, failed };
}

const money = (n: number) => `$${n.toFixed(2)}`;

// Two live facts and a running meter under the headline.
export function Stats() {
  const { offers } = useOffers();
  const free = offers?.reduce((n, o) => n + o.available, 0);
  const from = offers?.length ? Math.min(...offers.map((o) => o.usdPerHour)) : undefined;
  return (
    <div className="stats">
      <div>
        <b>{free ?? "…"}</b>
        <span>GPUs free right now</span>
      </div>
      <div>
        <b>{from !== undefined ? `$${(from / 3600).toFixed(5)}` : "…"}</b>
        <span>a second to start{from !== undefined ? `, which is ${money(from)} an hour` : ""}</span>
      </div>
      <Meter offers={offers} />
    </div>
  );
}

const clock = (s: number) => [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, "0")).join(":");

// A demo of per-second billing. It runs on the live price of a real card.
function Meter({ offers }: { offers: Offer[] | null }) {
  const card = offers?.find((o) => o.model === "a100") ?? offers?.filter((o) => o.memoryGb >= 24).sort((a, b) => a.usdPerHour - b.usdPerHour)[0];
  const [seconds, setSeconds] = useState(0);
  const [running, setRunning] = useState(true);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setSeconds((n) => (n >= 3599 ? 0 : n + 1)), 1000);
    return () => clearInterval(t);
  }, [running]);

  return (
    <div className="meter">
      <div className="meter-top">
        <span className={running ? "live" : "live off"}>{card ? `${card.name} at ${money(card.usdPerHour)} an hour` : "Loading a live price"}</span>
        <span className="tag">Demo</span>
      </div>
      <div className="meter-row">
        <b aria-live="off">{clock(seconds)}</b>
        <b className="cost">{card ? `$${((card.usdPerHour / 3600) * seconds).toFixed(4)}` : "…"}</b>
      </div>
      <div className="meter-row">
        <span>{running ? "Running. You pay for each second and nothing more." : "Stopped. The charge stops with it."}</span>
        <button onClick={() => (running ? setRunning(false) : (setSeconds(0), setRunning(true)))}>{running ? "Stop" : "Start again"}</button>
      </div>
    </div>
  );
}

// A few GPUs as cards, each linking into the marketplace.
export function GpuCards({ limit = 6 }: { limit?: number }) {
  const { offers, failed } = useOffers();
  if (failed) return <p className="quiet">The price list can't be loaded right now.</p>;
  if (!offers) return <p className="quiet">Loading live prices.</p>;
  const top = [...offers].sort((a, b) => b.memoryGb - a.memoryGb || a.usdPerHour - b.usdPerHour).slice(0, limit);
  if (!top.length) return <p className="quiet">Nothing is free at the moment. Check back soon.</p>;
  return (
    <div className="gpus">
      {top.map((o) => (
        <a className="gpu" key={`${o.model}-${o.memoryGb}`} href={`/market?gpu=${o.model}`}>
          <h3>{o.name}</h3>
          <span>{o.memoryGb} GB GPU memory</span>
          <p className="for">{goodFor(o.memoryGb)}</p>
          <div className="price">
            {money(o.usdPerHour)} <i>/ hr</i>
          </div>
          <em>{o.available} free</em>
        </a>
      ))}
    </div>
  );
}

// Shows what a deposit could turn into. Every input is the visitor's to change.
export function VramCalc({ compact = false }: { compact?: boolean }) {
  const { offers } = useOffers();
  const [deposit, setDeposit] = useState(5000);
  const [rate, setRate] = useState(7);
  const yieldUsd = monthlyYieldUsd(deposit, rate);
  const vram = monthlyVram(deposit, rate);

  const cheapest = (min: number) => offers?.filter((o) => o.memoryGb >= min).sort((a, b) => a.usdPerHour - b.usdPerHour)[0];
  const picks = [cheapest(24), cheapest(80), offers?.find((o) => o.model === "h100")].filter((o, i, all): o is Offer => !!o && all.findIndex((x) => x?.model === o.model) === i);

  return (
    <div className={compact ? "calc compact" : "calc"}>
      <div className="calc-in">
        <label htmlFor="dep">
          You deposit <b>${deposit.toLocaleString("en-US")}</b> of USDG
        </label>
        <input id="dep" type="range" min={500} max={50000} step={500} value={deposit} onChange={(e) => setDeposit(Number(e.target.value))} />
        <label htmlFor="rate">
          It earns <b>{rate}%</b> a year
        </label>
        <input id="rate" type="range" min={1} max={12} step={0.5} value={rate} onChange={(e) => setRate(Number(e.target.value))} />
        <p className="fine">Example rate. Move the slider to match the real one. Rates change and are never guaranteed.</p>
      </div>
      <div className="calc-out">
        <span>Every month you'd get about</span>
        <div className="big">{vram.toFixed(0)} vRAM</div>
        <span>
          from {money(yieldUsd)} of yield, with the {VRAM_BONUS}x bonus
        </span>
        {picks.length > 0 && (
          <ul>
            {picks.map((o) => (
              <li key={o.model}>
                <b>{gpuHours(vram, o.usdPerHour)} hours</b> on {o.name === "A100" || o.name === "H100" ? "an" : "a"} {o.name}
              </li>
            ))}
          </ul>
        )}
        <span className="fine">Your ${deposit.toLocaleString("en-US")} stays yours the whole time.</span>
      </div>
    </div>
  );
}

