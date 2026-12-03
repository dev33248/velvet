"use client";

import { useEffect, useMemo, useState } from "react";
import { goodFor, SETUPS, type SetupId } from "@/lib/catalog";
import type { Recommendation } from "@/lib/sizing";
import { Chat } from "./Chat";
import { useOffers, type Offer } from "./Live";
import { PayModal, type PayMethod } from "./PayModal";

const MEMORY = [0, 16, 24, 48, 80];
const HOURS = [1, 3, 8, 24, 72];
const METHODS: PayMethod[] = ["USDG", "NVDA", "AMD", "vRAM"];
const MIN_ORDER = 5;
const money = (n: number) => `$${n.toFixed(2)}`;

export function Market() {
  const { offers, failed } = useOffers();
  const [minMem, setMinMem] = useState(0);
  const [sort, setSort] = useState<"price" | "memory">("price");
  const [picked, setPicked] = useState<Offer | null>(null);
  const [chat, setChat] = useState(false);

  // /market?gpu=h100 opens that card's order form straight away.
  useEffect(() => {
    const want = new URLSearchParams(window.location.search).get("gpu");
    if (want && offers) setPicked(offers.filter((o) => o.model === want).sort((a, b) => b.memoryGb - a.memoryGb)[0] ?? null);
  }, [offers]);

  const shown = useMemo(() => {
    const list = (offers ?? []).filter((o) => o.memoryGb >= minMem);
    return list.sort((a, b) => (sort === "price" ? a.usdPerHour - b.usdPerHour : b.memoryGb - a.memoryGb || a.usdPerHour - b.usdPerHour));
  }, [offers, minMem, sort]);

  return (
    <>
      <section className="market">
        <div className="head">
          <div>
            <h2>Marketplace</h2>
            <p>Every GPU that's free right now, with the price you'll pay. Pick one and choose how long you need it.</p>
          </div>
          <button className="pill ghost" onClick={() => setChat(true)}>
            Not sure? Ask Velvet
          </button>
        </div>

        <div className="tools">
          <div className="seg" role="group" aria-label="Smallest GPU memory">
            {MEMORY.map((m) => (
              <button key={m} aria-pressed={minMem === m} onClick={() => setMinMem(m)}>
                {m === 0 ? "Any size" : `${m} GB+`}
              </button>
            ))}
          </div>
          <div className="seg" role="group" aria-label="Sort by">
            <button aria-pressed={sort === "price"} onClick={() => setSort("price")}>
              Cheapest
            </button>
            <button aria-pressed={sort === "memory"} onClick={() => setSort("memory")}>
              Biggest
            </button>
          </div>
        </div>

        {failed && <p className="quiet">The price list can't be loaded right now. Try again in a minute.</p>}
        {!failed && !offers && <p className="quiet">Loading live prices.</p>}
        {offers && shown.length === 0 && <p className="quiet">Nothing that size is free right now. Try a smaller size or check back soon.</p>}
        {shown.length > 0 && (
          <ul className="rows">
            {shown.map((o) => (
              <li key={`${o.model}-${o.memoryGb}`}>
                <div>
                  <h3>{o.name}</h3>
                  <span>
                    {o.memoryGb} GB GPU memory. {goodFor(o.memoryGb)}.
                  </span>
                </div>
                <em>{o.available} free</em>
                <div className="price">
                  {money(o.usdPerHour)} <i>/ hr</i>
                </div>
                <button className="pill" onClick={() => setPicked(o)}>
                  Rent
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {picked && <Order offer={picked} onClose={() => setPicked(null)} />}

      {chat && (
        <div className="veil" role="dialog" aria-modal="true" aria-label="Ask Velvet" onClick={(e) => e.target === e.currentTarget && setChat(false)}>
          <div className="helper">
            <Chat />
            <button className="pill ghost" onClick={() => setChat(false)}>
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function Order({ offer, onClose }: { offer: Offer; onClose: () => void }) {
  const [setup, setSetup] = useState<SetupId>("jupyter");
  const [count, setCount] = useState(1);
  // Start on the shortest rental that reaches the minimum order.
  const [hours, setHours] = useState(() => HOURS.find((h) => offer.usdPerHour * h >= MIN_ORDER) ?? HOURS[HOURS.length - 1]);
  const [method, setMethod] = useState<PayMethod>("USDG");
  const [paying, setPaying] = useState(false);
  const max = Math.min(offer.available, 8);
  const perHour = Math.round(offer.usdPerHour * count * 100) / 100;
  const total = Math.round(perHour * hours * 100) / 100;
  const tooSmall = total < MIN_ORDER;

  const rec: Recommendation = {
    setup: { id: setup, name: SETUPS[setup].name },
    gpu: { model: offer.model, name: offer.name, memoryGb: offer.memoryGb },
    count,
    hours,
    usdPerHour: perHour,
    totalUsd: total,
    why: "",
    notes: [],
  };

  if (paying) return <PayModal rec={rec} method={method} onClose={onClose} />;

  return (
    <div className="veil" role="dialog" aria-modal="true" aria-label={`Rent ${offer.name}`} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="box modal order">
        <div className="box-head">
          <h2>Rent {offer.name}</h2>
          <span className="live">{offer.available} free</span>
        </div>
        <div className="body">
          <h4>What should be on it?</h4>
          <div className="opts">
            {Object.values(SETUPS).map((s) => (
              <button key={s.id} aria-pressed={setup === s.id} onClick={() => setSetup(s.id)}>
                {s.name}
              </button>
            ))}
          </div>

          <h4>How many?</h4>
          <div className="step">
            <button aria-label="One fewer" disabled={count <= 1} onClick={() => setCount(count - 1)}>
              -
            </button>
            <b>{count}</b>
            <button aria-label="One more" disabled={count >= max} onClick={() => setCount(count + 1)}>
              +
            </button>
            <span>
              {offer.memoryGb * count} GB GPU memory in total
            </span>
          </div>

          <h4>For how long?</h4>
          <div className="opts">
            {HOURS.map((h) => (
              <button key={h} aria-pressed={hours === h} onClick={() => setHours(h)}>
                {h < 24 ? `${h} ${h === 1 ? "hour" : "hours"}` : `${h / 24} ${h === 24 ? "day" : "days"}`}
              </button>
            ))}
            <input type="number" min={1} max={720} placeholder="Other" aria-label="A different number of hours" value={HOURS.includes(hours) ? "" : hours} onChange={(e) => setHours(Math.min(720, Math.max(1, Math.round(Number(e.target.value) || 1))))} />
          </div>

          <h4>Pay with</h4>
          <div className="opts">
            {METHODS.map((m) => (
              <button key={m} aria-pressed={method === m} onClick={() => setMethod(m)}>
                {m}
                {m !== "USDG" && <i>soon</i>}
              </button>
            ))}
          </div>

          <div className="sum">
            <span>
              {money(perHour)} an hour for {hours} {hours === 1 ? "hour" : "hours"}
            </span>
            <b>{money(total)}</b>
          </div>
          {method !== "USDG" && <p className="err">Paying with {method} opens soon. Choose USDG for now.</p>}
          {tooSmall && <p className="err">The smallest order is ${MIN_ORDER}. Add more time to reach it.</p>}
          <button className="btn" disabled={tooSmall || method !== "USDG"} onClick={() => setPaying(true)}>
            Continue to payment
          </button>
          <button className="ghost" onClick={onClose}>
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
