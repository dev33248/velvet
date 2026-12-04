"use client";

import { useEffect, useState } from "react";
import { useOffers, type Offer } from "./Live";

const FALLBACK: Offer[] = [{ model: "rtx3090", name: "RTX 3090", memoryGb: 24, available: 0, usdPerHour: 0.2 }];
const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// The cheapest, a middle one and the biggest, so the meter has range.
function picks(offers: Offer[]): Offer[] {
  const byPrice = [...offers].sort((a, b) => a.usdPerHour - b.usdPerHour);
  if (byPrice.length <= 3) return byPrice;
  return [byPrice[0], byPrice[Math.floor(byPrice.length / 2)], byPrice[byPrice.length - 1]];
}

// The hero: a meter that bills the visitor's own time on the page, at live prices.
export function Meter() {
  const { offers } = useOffers();
  const [secs, setSecs] = useState(0);
  const [pick, setPick] = useState(0);

  useEffect(() => {
    const t0 = Date.now();
    const t = setInterval(() => setSecs((Date.now() - t0) / 1000), 200);
    return () => clearInterval(t);
  }, []);

  const list = picks(offers?.length ? offers : FALLBACK);
  const gpu = list[Math.min(pick, list.length - 1)];
  const cost = (secs * gpu.usdPerHour) / 3600;

  return (
    <div className="lp-meter" aria-live="off">
      <p>You've been on this page for</p>
      <div className="lp-time">{clock(secs)}</div>
      <p>
        On {/^[AEFHILMNORSX]/.test(gpu.name) ? "an" : "a"} {gpu.name}, that would have cost
      </p>
      <div className="lp-cost">${cost.toFixed(4)}</div>
      <div className="lp-picks" role="group" aria-label="Choose a GPU for the meter">
        {list.map((o, i) => (
          <button key={`${o.model}-${o.memoryGb}`} aria-pressed={i === pick} onClick={() => setPick(i)}>
            {o.name}
            <span>${o.usdPerHour.toFixed(2)} an hour</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// The live price list, short, each row going to the marketplace.
export function NowShowing() {
  const { offers, failed } = useOffers();
  if (failed) return <p className="lp-quiet">The price list can't be loaded right now. The marketplace has it.</p>;
  if (!offers) return <p className="lp-quiet">Loading live prices.</p>;
  const rows = [...offers].sort((a, b) => a.usdPerHour - b.usdPerHour).slice(0, 5);
  return (
    <ul className="lp-board">
      {rows.map((o) => (
        <li key={`${o.model}-${o.memoryGb}`}>
          <a href={`/market?gpu=${o.model}`}>
            <b>{o.name}</b>
            <span>{o.memoryGb} GB of GPU memory</span>
            <span className="per-s">${(o.usdPerHour / 3600).toFixed(5)} a second</span>
            <em>${o.usdPerHour.toFixed(2)}</em>
            <span className="hr">an hour</span>
          </a>
        </li>
      ))}
    </ul>
  );
}
