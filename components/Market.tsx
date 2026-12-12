"use client";

import { useEffect, useMemo, useState } from "react";
import { goodFor, SETUPS, type SetupId } from "@/lib/catalog";
import { cost, estimate, TASKS, took } from "@/lib/estimate";
import type { Recommendation } from "@/lib/sizing";
import { Chat } from "./Chat";
import { useOffers, type Offer } from "./Live";
import { PayModal, type PayMethod } from "./PayModal";
import { useAccount, useModal } from "./Wallet";

const MEMORY = [0, 16, 24, 48, 80];
// What people come to run, and the smallest GPU memory that fits it.
const JOBS: { id: string; label: string; gb: number }[] = [
  { id: "small", label: "Notebooks and small models", gb: 16 },
  { id: "images", label: "Flux or SDXL images", gb: 24 },
  { id: "chat35", label: "A chat model up to 35B", gb: 32 },
  { id: "video", label: "Big image or video models", gb: 48 },
  { id: "chat70", label: "A 70B chat model or fine-tuning", gb: 80 },
];
const BUDGETS = [1, 5, 10, 25, 50];
// Limits a customer can put on a machine so it stops itself.
const CAPS: { id: string; label: string; minutes?: number; usd?: number }[] = [
  { id: "none", label: "No limit" },
  { id: "m15", label: "15 minutes", minutes: 15 },
  { id: "m60", label: "1 hour", minutes: 60 },
  { id: "d1", label: "$1 spent", usd: 1 },
  { id: "d5", label: "$5 spent", usd: 5 },
];
const money = (n: number) => `$${n.toFixed(2)}`;

export function Market() {
  const { offers, failed } = useOffers();
  const [minMem, setMinMem] = useState(0);
  const [sort, setSort] = useState<"price" | "memory">("price");
  const [picked, setPicked] = useState<Offer | null>(null);
  const [init, setInit] = useState<{ setup?: SetupId; count?: number }>({});
  const [miss, setMiss] = useState(false);
  const [job, setJob] = useState("");
  const [chat, setChat] = useState(false);
  const [taskId, setTaskId] = useState("");
  const [amount, setAmount] = useState(0);
  const task = TASKS.find((t) => t.id === taskId);
  useModal(() => setChat(false), chat);

  // /market?gpu=h100 opens that card's order form straight away.
  useEffect(() => {
    // Add &gb, &setup and &count and it opens exactly that order again, at today's price.
    const q = new URLSearchParams(window.location.search);
    const want = q.get("gpu");
    if (!want || !offers) return;
    const gb = Number(q.get("gb"));
    const same = offers.filter((o) => o.model === want).sort((a, b) => b.memoryGb - a.memoryGb);
    const hit = (gb ? same.find((o) => o.memoryGb === gb) : same[0]) ?? null;
    const setup = q.get("setup") as SetupId | null;
    setInit({ setup: setup && SETUPS[setup]?.ready ? setup : undefined, count: Number(q.get("count")) || undefined });
    setPicked(hit);
    setMiss(!hit);
  }, [offers]);

  const shown = useMemo(() => {
    const need = JOBS.find((j) => j.id === job)?.gb ?? 0;
    const list = (offers ?? []).filter((o) => o.memoryGb >= Math.max(minMem, need));
    // With a job sized up, only cards we can estimate are shown, cheapest total first.
    if (task && amount) {
      return list
        .map((o) => ({ o, est: estimate(task, amount, o.model, o.memoryGb, o.usdPerHour) }))
        .filter((r) => r.est)
        .sort((a, b) => a.est!.usd - b.est!.usd);
    }
    // With a job picked the cheapest card that fits always comes first.
    return list
      .sort((a, b) => (sort === "price" || need ? a.usdPerHour - b.usdPerHour : b.memoryGb - a.memoryGb || a.usdPerHour - b.usdPerHour))
      .map((o) => ({ o, est: null as ReturnType<typeof estimate> }));
  }, [offers, minMem, sort, job, task, amount]);
  const sized = !!(task && amount);
  const fastest = sized && shown.length > 1 ? shown.reduce((a, b) => (b.est!.seconds < a.est!.seconds ? b : a)).o : null;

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

        <div className="jobs">
          <span>What do you want to run?</span>
          <div>
            {JOBS.map((j) => (
              <button key={j.id} aria-pressed={job === j.id} onClick={() => setJob(job === j.id ? "" : j.id)}>
                {j.label}
              </button>
            ))}
          </div>
        </div>
        <div className="jobs sizeup">
          <span>How big is the job?</span>
          <div>
            {TASKS.map((t) => (
              <button
                key={t.id}
                aria-pressed={taskId === t.id}
                onClick={() => {
                  setTaskId(taskId === t.id ? "" : t.id);
                  setAmount(taskId === t.id ? 0 : t.sizes[1]);
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
          {task && (
            <div className="amounts">
              {task.sizes.map((n) => (
                <button key={n} aria-pressed={amount === n} onClick={() => setAmount(n)}>
                  {n.toLocaleString("en-US")}
                </button>
              ))}
              <label>
                <input
                  type="number"
                  min={1}
                  max={1000000}
                  inputMode="numeric"
                  aria-label={`Number of ${task.unit}`}
                  value={amount || ""}
                  onChange={(e) => setAmount(Math.max(0, Math.min(1000000, Math.floor(Number(e.target.value) || 0))))}
                />
                {task.unit}
              </label>
            </div>
          )}
          {sized && <p className="quiet estnote">Rough estimates from public speed tests. Your model and settings will move them.</p>}
        </div>
        {miss && <p className="quiet missline">That GPU isn't free right now. Here's what is.</p>}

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
        {!failed && !offers && (
          <ul className="rows skel" aria-label="Loading live prices">
            {[0, 1, 2, 3].map((i) => (
              <li key={i}>
                <div>
                  <h3>&nbsp;</h3>
                  <span>&nbsp;</span>
                </div>
                <i />
              </li>
            ))}
          </ul>
        )}
        {offers && shown.length === 0 && <p className="quiet">{sized ? "No free card can run that job right now. Check back soon." : "Nothing that size is free right now. Try a smaller size or check back soon."}</p>}
        {shown.length > 0 && (
          <ul className="rows">
            {shown.map(({ o, est }, i) => (
              <li key={`${o.model}-${o.memoryGb}`} className={(job || sized) && i === 0 ? "best" : undefined}>
                <div>
                  <h3>
                    {o.name}
                    {sized && i === 0 && <i className="fit">Cheapest for this</i>}
                    {!sized && job && i === 0 && <i className="fit">Best fit</i>}
                    {fastest === o && i !== 0 && <i className="fit fast">Fastest</i>}
                  </h3>
                  {est ? (
                    <span className="est">
                      About <b>{took(est.seconds)}</b> and <b>{cost(est.usd)}</b> for {amount.toLocaleString("en-US")} {task!.unit}.
                    </span>
                  ) : (
                    <span>
                      {o.memoryGb} GB GPU memory. {goodFor(o.memoryGb)}.
                    </span>
                  )}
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

      {picked && <Order offer={picked} init={init} onClose={() => setPicked(null)} />}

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

function Order({ offer, onClose, init }: { offer: Offer; onClose: () => void; init?: { setup?: SetupId; count?: number } }) {
  useModal(onClose);
  const [setup, setSetup] = useState<SetupId>(init?.setup ?? "jupyter");
  const [count, setCount] = useState(Math.min(init?.count ?? 1, Math.min(offer.available, 8)));
  const [budget, setBudget] = useState(5);
  const [capId, setCapId] = useState("none");
  const method: PayMethod = "USDG";
  const [paying, setPaying] = useState(false);
  const [starting, setStarting] = useState(false);
  const [msg, setMsg] = useState("");
  const a = useAccount();
  const credit = a.acct?.balanceUsd ?? 0;
  const max = Math.min(offer.available, 8);

  const cap = CAPS.find((c) => c.id === capId) ?? CAPS[0];

  async function start() {
    setStarting(true);
    setMsg("");
    try {
      const r = await fetch("/api/machines", { method: "POST", body: JSON.stringify({ model: offer.model, memoryGb: offer.memoryGb, count, setup, capMinutes: cap.minutes, capUsd: cap.usd }) });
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
          <div className="rate-line">
            <b>{money(perHour)}</b>
            <span>
              an hour, billed by the second
              <br />
              {offer.memoryGb * count} GB of GPU memory
            </span>
          </div>

          <h4>What should be on it?</h4>
          <div className="opts">
            {Object.values(SETUPS)
              .filter((s) => s.ready)
              .map((s) => (
                <button key={s.id} aria-pressed={setup === s.id} title={s.blurb} onClick={() => setSetup(s.id)}>
                  {s.name}
                </button>
              ))}
          </div>

          {max > 1 && (
            <>
              <h4>How many cards?</h4>
              <div className="step">
                <button aria-label="One fewer" disabled={count <= 1} onClick={() => setCount(count - 1)}>
                  -
                </button>
                <b>{count}</b>
                <button aria-label="One more" disabled={count >= max} onClick={() => setCount(count + 1)}>
                  +
                </button>
              </div>
            </>
          )}

          <h4>Stop it automatically?</h4>
          <div className="opts">
            {CAPS.map((c) => (
              <button key={c.id} aria-pressed={capId === c.id} onClick={() => setCapId(c.id)}>
                {c.id === "none" ? c.label : `At ${c.label}`}
              </button>
            ))}
          </div>
          <p className="fine" style={{ margin: "10px 0 0" }}>
            {cap.minutes
              ? `It stops itself after ${cap.label}, at about ${money((perHour * cap.minutes) / 60)}.`
              : cap.usd
                ? `It stops itself once it has cost ${money(cap.usd)}, after about ${span(cap.usd / perHour)}.`
                : "It runs until you stop it or your credit runs out."}
          </p>

          <h4>{credit > 0 ? "Add more credit (optional)" : "How much credit to add?"}</h4>
          <div className="opts">
            {BUDGETS.map((b) => (
              <button key={b} aria-pressed={budget === b} onClick={() => setBudget(b)}>
                ${b}
              </button>
            ))}
            <input type="number" min={1} max={5000} placeholder="Other" aria-label="A different amount in dollars" value={BUDGETS.includes(budget) ? "" : budget} onChange={(e) => setBudget(Math.min(5000, Math.max(0, Math.round(Number(e.target.value) || 0))))} />
          </div>
          <p className="fine" style={{ margin: "10px 0 14px" }}>
            {empty ? "Add any amount to start." : `${money(budget)} runs this for about ${span(hours)}.`} Paid in USDG on Robinhood Chain. Stop any time and keep what's left.
          </p>

          {a.acct && (
            <p className="have">
              You have <b>{money(credit)}</b> of credit{credit > 0 ? `, enough for about ${span(credit / perHour)} on this.` : "."}
            </p>
          )}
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
