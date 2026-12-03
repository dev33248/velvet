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

// Three live facts under the headline.
export function Stats() {
  const { offers } = useOffers();
  const free = offers?.reduce((n, o) => n + o.available, 0);
  const from = offers?.length ? Math.min(...offers.map((o) => o.usdPerHour)) : undefined;
  // What the example deposit buys on the cheapest card that suits real work.
  const card = offers?.filter((o) => o.memoryGb >= 24).sort((a, b) => a.usdPerHour - b.usdPerHour)[0];
  const hours = card ? gpuHours(monthlyVram(5000, 7), card.usdPerHour) : undefined;
  return (
    <div className="stats">
      <div>
        <b>{free ?? "…"}</b>
        <span>GPUs free right now</span>
      </div>
      <div>
        <b>{from !== undefined ? money(from) : "…"}</b>
        <span>an hour to start</span>
      </div>
      <div>
        <b>{hours ?? "…"}</b>
        <span>GPU hours a month from a $5,000 deposit, as an example</span>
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

const ASSETS = [
  { id: "USDG", rate: 7 },
  { id: "NVDA", rate: 4 },
  { id: "AMD", rate: 4 },
];

// Shows what a deposit could turn into. Every input is the visitor's to change.
export function VramCalc({ compact = false }: { compact?: boolean }) {
  const { offers } = useOffers();
  const [asset, setAsset] = useState("USDG");
  const [deposit, setDeposit] = useState(5000);
  const [rate, setRate] = useState(7);
  const yieldUsd = monthlyYieldUsd(deposit, rate);
  const vram = monthlyVram(deposit, rate);

  const cheapest = (min: number) => offers?.filter((o) => o.memoryGb >= min).sort((a, b) => a.usdPerHour - b.usdPerHour)[0];
  const picks = [cheapest(24), cheapest(80), offers?.find((o) => o.model === "h100")].filter((o, i, all): o is Offer => !!o && all.findIndex((x) => x?.model === o.model) === i);

  return (
    <div className={compact ? "calc compact" : "calc"}>
      <div className="calc-in">
        <div className="seg" role="group" aria-label="What you deposit">
          {ASSETS.map((a) => (
            <button key={a.id} aria-pressed={asset === a.id} onClick={() => (setAsset(a.id), setRate(a.rate))}>
              {a.id}
            </button>
          ))}
        </div>
        <label htmlFor="dep">
          You deposit <b>${deposit.toLocaleString("en-US")}</b> of {asset}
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

// A ticker of live prices.
export function PriceTape() {
  const { offers } = useOffers();
  if (!offers?.length) return null;
  return (
    <div className="tape" aria-hidden="true">
      <div>
        {[0, 1].map((k) => (
          <span key={k}>
            {offers.map((o) => (
              <span key={`${o.model}-${o.memoryGb}`}>
                {o.name} <i>{money(o.usdPerHour)}/hr</i>
              </span>
            ))}
          </span>
        ))}
      </div>
    </div>
  );
}
