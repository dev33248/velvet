"use client";

import { useEffect, useMemo, useState } from "react";
import { goodFor, SETUPS, type SetupId } from "@/lib/catalog";
import type { Recommendation } from "@/lib/sizing";
import { Chat } from "./Chat";
import { useOffers, type Offer } from "./Live";
import { PayModal, type PayMethod } from "./PayModal";
import { useAccount } from "./Wallet";

const MEMORY = [0, 16, 24, 48, 80];
const BUDGETS = [1, 5, 10, 25, 50];
const METHODS: PayMethod[] = ["USDG", "NVDA", "AMD", "vRAM"];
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
            <p>Every GPU that's free right now. Pay as you go, billed by the second, with no minimum. Stop whenever you like and keep what's left.</p>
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

// Turns a number of hours into plain words.
function span(hours: number): string {
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} minutes`;
  if (hours < 48) return `${hours < 10 ? Math.round(hours * 10) / 10 : Math.round(hours)} hours`;
  return `${Math.round(hours / 24)} days`;
}

function Order({ offer, onClose }: { offer: Offer; onClose: () => void }) {
  const [setup, setSetup] = useState<SetupId>("jupyter");
  const [count, setCount] = useState(1);
  const [budget, setBudget] = useState(5);
  const [method, setMethod] = useState<PayMethod>("USDG");
  const [paying, setPaying] = useState(false);
  const [starting, setStarting] = useState(false);
  const [msg, setMsg] = useState("");
  const a = useAccount();
  const credit = a.acct?.balanceUsd ?? 0;
  const max = Math.min(offer.available, 8);

  async function start() {
    setStarting(true);
    setMsg("");
    try {
      const r = await fetch("/api/machines", { method: "POST", body: JSON.stringify({ model: offer.model, memoryGb: offer.memoryGb, count, setup }) });
      if (r.ok) return void (window.location.href = "/machines");
      setMsg((await r.json().catch(() => ({}))).error ?? "The machine couldn't be started. Try again.");
    } catch {
      setMsg("We couldn't reach the server. Check your connection and try again.");
    }
    setStarting(false);
  }
  const perHour = Math.round(offer.usdPerHour * count * 100) / 100;
  const hours = budget / perHour;
  const empty = budget <= 0;

  const rec: Recommendation = {
    setup: { id: setup, name: SETUPS[setup].name },
    gpu: { model: offer.model, name: offer.name, memoryGb: offer.memoryGb },
    count,
    hours: Math.round(hours * 10) / 10,
    usdPerHour: perHour,
    totalUsd: budget,
    why: "",
    notes: [],
  };

  if (paying) return <PayModal rec={rec} method={method} payer={a.acct?.wallet} onClose={() => setPaying(false)} onPaid={a.load} />;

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
              <button key={s.id} aria-pressed={setup === s.id} disabled={!s.ready} title={s.ready ? s.blurb : "Opens soon"} onClick={() => setSetup(s.id)}>
                {s.name}
                {!s.ready && <i>soon</i>}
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
            <span>{offer.memoryGb * count} GB GPU memory in total</span>
          </div>

          <h4>Add credit</h4>
          <div className="opts">
            {BUDGETS.map((b) => (
              <button key={b} aria-pressed={budget === b} onClick={() => setBudget(b)}>
                ${b}
              </button>
            ))}
            <input type="number" min={1} max={5000} placeholder="Other" aria-label="A different amount in dollars" value={BUDGETS.includes(budget) ? "" : budget} onChange={(e) => setBudget(Math.min(5000, Math.max(0, Math.round(Number(e.target.value) || 0))))} />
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
              Pay as you go: {money(perHour)} an hour, billed by the second.
              <br />
              {empty ? "Add any amount to start." : `${money(budget)} runs for about ${span(hours)}. Stop any time and keep what's left.`}
            </span>
            <b>{money(budget)}</b>
          </div>
          {a.acct && (
            <p className="have">
              You have <b>{money(credit)}</b> of credit{credit > 0 ? `, enough for about ${span(credit / perHour)} on this.` : "."}
            </p>
          )}
          {method !== "USDG" && <p className="err">Paying with {method} opens soon. Choose USDG for now.</p>}
          {(msg || a.note || a.error) && <p className="err">{msg || a.note || a.error}</p>}
          {!a.acct && !a.address ? (
            <button className="btn" onClick={a.connect}>
              Connect wallet
            </button>
          ) : !a.acct ? (
            <button className="btn" disabled={a.busy} onClick={a.signIn}>
              {a.busy ? "Check your wallet" : "Sign in to continue"}
            </button>
          ) : credit > 0 ? (
            <>
              <button className="btn" disabled={starting} onClick={start}>
                {starting ? "Starting" : "Start machine"}
              </button>
              <button className="btn alt" disabled={empty || method !== "USDG"} onClick={() => setPaying(true)}>
                Add {money(budget)} more credit
              </button>
            </>
          ) : (
            <button className="btn" disabled={empty || method !== "USDG"} onClick={() => setPaying(true)}>
              Add {money(budget)} credit
            </button>
          )}
          <button className="ghost" onClick={onClose}>
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}
