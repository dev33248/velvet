"use client";

import { useEffect, useState } from "react";

type Offer = { model: string; name: string; memoryGb: number; available: number; usdPerHour: number };

// Live price list, straight from the same source the chat uses.
export function Prices() {
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/prices")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setOffers(d.offers ?? []))
      .catch(() => setFailed(true));
  }, []);

  // Show the biggest cards first, they are what people come for.
  const top = offers ? [...offers].sort((a, b) => b.memoryGb - a.memoryGb || a.usdPerHour - b.usdPerHour).slice(0, 6) : [];

  return (
    <div className="box" id="gpus">
      <div className="box-head">
        <h2>GPUs right now</h2>
        <span className="live">live</span>
      </div>
      {failed && <div className="note"><p>The price list can't be loaded right now.</p></div>}
      {!failed && !offers && <div className="note"><p>Loading prices.</p></div>}
      {offers && top.length === 0 && <div className="note"><p>Nothing is free at the moment. Check back soon.</p></div>}
      {top.length > 0 && (
        <ul className="rates">
          {top.map((o) => (
            <li key={`${o.model}-${o.memoryGb}`}>
              <b>{o.name}</b>
              <span>
                {o.memoryGb} GB GPU memory, {o.available} free
              </span>
              <em>
                ${o.usdPerHour.toFixed(2)} <i>/ hr</i>
              </em>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
