"use client";

import { useEffect, useMemo, useState, useRef } from "react";
import { goodFor, ORDER_SETUPS, SETUP_ETA, SETUPS, type SetupId } from "@/lib/catalog";
import { cost, estimate, TASKS, took } from "@/lib/estimate";
import type { Recommendation } from "@/lib/sizing";
import { Chat } from "./Chat";
import { useOffers, type Offer, type SoldOut } from "./Live";
import { countryName, REGIONS, type RegionId } from "@/lib/places";
import { FEATURED, repoOf, type ModelMode, type ModelPlan } from "@/lib/hf";

// "In the US, Germany and 3 more countries." from two-letter codes.
function placesLine(codes?: string[]): string {
  if (!codes?.length) return "";
  const n = codes.slice(0, 2).map(countryName);
  const more = codes.length - n.length;
  return `In ${n.join(n.length === 2 && !more ? " and " : ", ")}${more ? ` and ${more} more ${more === 1 ? "country" : "countries"}` : ""}.`;
}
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
// A holder price can land between cents, so it shows a third decimal when it does.
const fine = (n: number) => (Math.abs(n * 100 - Math.round(n * 100)) > 1e-6 ? `$${n.toFixed(3)}` : money(n));
const keyOf = (o: { model: string; memoryGb: number }) => `${o.model}-${o.memoryGb}`;

// A setup someone saved to start again later. Kept in this browser.
type Saved = { name: string; model: string; memoryGb: number; setup: SetupId; count: number; capId: string };
const SAVED = "velvet.setups";
function readSaved(): Saved[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(SAVED) ?? "[]");
    return Array.isArray(v) ? v.slice(0, 12) : [];
  } catch {
    return [];
  }
}
function writeSaved(list: Saved[]) {
  try {
    window.localStorage.setItem(SAVED, JSON.stringify(list.slice(0, 12)));
  } catch {
    // Private windows can refuse storage. The setup just isn't kept.
  }
}

// A price alert kept in this browser. It is checked while a Velvet tab is open.
type Watch = { key: string; name: string; below: number };
const WATCH = "velvet.alerts";
function readWatch(): Watch[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(WATCH) ?? "[]");
    return Array.isArray(v) ? v.slice(0, 12) : [];
  } catch {
    return [];
  }
}
function writeWatch(list: Watch[]) {
  try {
    window.localStorage.setItem(WATCH, JSON.stringify(list));
  } catch {
    // Without storage the alert only lasts until the page closes.
  }
}

// How a card's price has moved, drawn from one price an hour.
function Trend({ prices }: { prices: number[] }) {
  if (prices.length < 3) return null;
  const lo = Math.min(...prices), hi = Math.max(...prices), flat = hi - lo < 0.005;
  const pts = prices.map((p, i) => `${(i / (prices.length - 1)) * 96 + 2},${flat ? 12 : 21 - ((p - lo) / (hi - lo)) * 18}`).join(" ");
  const hours = prices.length;
  const label = hours < 48 ? `last ${hours} hours` : `last ${Math.round(hours / 24)} days`;
  return (
    <span className="trend" title={`Price over the ${label}: low ${money(lo)}, high ${money(hi)}`}>
      <svg viewBox="0 0 100 24" width="100" height="24" aria-hidden="true">
        <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      {flat ? `Steady, ${label}` : `${money(lo)} to ${money(hi)}, ${label}`}
    </span>
  );
}


// Cards with none free right now. A signed-in wallet can ask to be told the
// moment one is, on Telegram if connected and on the site.
function SoldOutList() {
  const { soldOut } = useOffers();
  const a = useAccount();
  const [waits, setWaits] = useState<NonNullable<NonNullable<typeof a.acct>["waits"]>>([]);
  const [msg, setMsg] = useState("");
  useEffect(() => setWaits(a.acct?.waits ?? []), [a.acct?.waits]);
  if (!soldOut.length) return null;
  const waiting = (o: SoldOut) => waits.find((x) => x.model === o.model && x.memoryGb === o.memoryGb && !x.freeAt);
  async function toggle(o: SoldOut) {
    setMsg("");
    const on = !!waiting(o);
    const r = await fetch("/api/waitlist", { method: on ? "DELETE" : "POST", body: JSON.stringify({ model: o.model, memoryGb: o.memoryGb, gpu: o.name }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (r?.ok) setWaits(d.waits ?? []);
    else setMsg(d?.error ?? "That didn't work. Try again.");
  }
  return (
    <div className="soldout">
      <h3>Sold out right now</h3>
      <p>{a.acct ? "Tap one and we'll tell you the moment it's free, here and on Telegram if you've connected it." : "Sign in and we'll tell you the moment one of these is free."}</p>
      <ul>
        {soldOut.map((o) => {
          const on = !!waiting(o);
          return (
            <li key={`${o.model}-${o.memoryGb}`}>
              <b>{o.name}</b>
              <span>{`${o.memoryGb} GB, last ${money(o.usdPerHour)} an hour`}</span>
              {a.acct && (
                <button className={on ? "pill" : "pill ghost"} aria-pressed={on} onClick={() => void toggle(o)}>
                  {on ? "We'll tell you" : "Tell me when it's free"}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {msg && <p className="err">{msg}</p>}
    </div>
  );
}

export function Market() {
  const { offers, failed } = useOffers();
  const [minMem, setMinMem] = useState(0);
  const [sort, setSort] = useState<"price" | "memory">("price");
  const [picked, setPicked] = useState<Offer | null>(null);
  const [init, setInit] = useState<{ setup?: SetupId; count?: number; capId?: string; hf?: string }>({});
  const [cmp, setCmp] = useState<string[]>([]);
  const [table, setTable] = useState(false);
  const [saved, setSaved] = useState<Saved[]>([]);
  useEffect(() => setSaved(readSaved()), []);
  useModal(() => setTable(false), table);
  const picks = (offers ?? []).filter((o) => cmp.includes(keyOf(o)));
  // Price alerts: checked once a minute against fresh prices while this page is open.
  const [watch, setWatch] = useState<Watch[]>([]);
  const [asking, setAsking] = useState<{ key: string; value: string } | null>(null);
  const [hits, setHits] = useState<string[]>([]);
  useEffect(() => setWatch(readWatch()), []);
  useEffect(() => {
    if (!watch.length) return;
    const check = (list: Offer[]) => {
      const fired = watch.filter((a) => list.some((o) => keyOf(o) === a.key && o.usdPerHour <= a.below));
      if (!fired.length) return;
      const lines = fired.map((a) => `${a.name} is at ${money(list.find((o) => keyOf(o) === a.key)!.usdPerHour)} an hour, at or under your ${money(a.below)} alert.`);
      setHits((h) => [...lines, ...h].slice(0, 4));
      const rest = watch.filter((a) => !fired.includes(a));
      setWatch(rest);
      writeWatch(rest);
      document.title = "Price alert | Velvet";
      if (typeof Notification !== "undefined" && Notification.permission === "granted") lines.forEach((l) => new Notification("Velvet price alert", { body: l }));
    };
    if (offers) check(offers);
    const t = setInterval(() => {
      fetch("/api/prices", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => d?.offers && check(d.offers as Offer[]))
        .catch(() => {});
    }, 60_000);
    return () => clearInterval(t);
  }, [watch, offers]);
  function setAlert(o: Offer, value: string) {
    const below = Math.round(Number(value) * 100) / 100;
    if (!(below >= 0.01 && below <= 100)) return;
    const next = [{ key: keyOf(o), name: o.name, below }, ...watch.filter((a) => a.key !== keyOf(o))].slice(0, 12);
    setWatch(next);
    writeWatch(next);
    setAsking(null);
    if (typeof Notification !== "undefined" && Notification.permission === "default") Notification.requestPermission().catch(() => {});
  }
  function dropAlert(key: string) {
    const next = watch.filter((a) => a.key !== key);
    setWatch(next);
    writeWatch(next);
  }
  function openSaved(s: Saved) {
    const hit = (offers ?? []).find((o) => o.model === s.model && o.memoryGb === s.memoryGb) ?? null;
    setInit({ setup: SETUPS[s.setup]?.ready ? s.setup : undefined, count: s.count, capId: s.capId });
    setPicked(hit);
    setMiss(!hit);
  }
  // One tap on a model opens the cheapest card it fits, set up to run it.
  function openModel(repo: string, minGb: number) {
    const hit = (offers ?? []).filter((o) => o.memoryGb >= minGb).sort((a, b) => a.usdPerHour - b.usdPerHour)[0] ?? null;
    setInit({ setup: "model", hf: repo });
    setPicked(hit);
    setMiss(!hit);
  }
  function dropSaved(name: string) {
    const next = saved.filter((s) => s.name !== name);
    setSaved(next);
    writeSaved(next);
  }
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
    // /market?hf=owner/model opens that model on the cheapest card it could fit.
    const hfq = q.get("hf");
    if (hfq && !want && offers) {
      const f = FEATURED.find((x) => x.repo === repoOf(hfq));
      return void openModel(repoOf(hfq) ?? hfq, f?.minGb ?? 24);
    }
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

  // The three choosers above the GPUs open as small panels. Picking something, or clicking away, closes them.
  const tucks = useRef<HTMLDivElement>(null);
  const shut = () => tucks.current?.querySelectorAll("details[open]").forEach((d) => ((d as HTMLDetailsElement).open = false));
  useEffect(() => {
    const away = (e: Event) => {
      if (tucks.current && e.target instanceof Node && !tucks.current.contains(e.target)) shut();
    };
    document.addEventListener("click", away);
    return () => document.removeEventListener("click", away);
  }, []);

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

        {saved.length > 0 && (
          <div className="jobs mine">
            <span>Your setups</span>
            <div>
              {saved.map((s) => (
                <span key={s.name} className="chip">
                  <button onClick={() => openSaved(s)} disabled={!offers}>
                    {s.name}
                  </button>
                  <button aria-label={`Remove ${s.name}`} onClick={() => dropSaved(s.name)}>
                    ×
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="tucks" ref={tucks}>
        <details className="tuck" {...{ name: "tuck" }}>
          <summary>Run a model in one tap</summary>
          <div className="tuck-pop jobs models">
          <div onClick={shut}>
            {FEATURED.map((f) => (
              <button key={f.repo} title={f.blurb} onClick={() => openModel(f.repo, f.minGb)}>
                {f.name}
              </button>
            ))}
            <button onClick={() => openModel("", 24)}>Paste any Hugging Face model</button>
          </div>
          <p className="modelnote">Works with any public model on Hugging Face, including the 5,000+ abliterated ones.</p>
          </div>
        </details>

        <details className={`tuck${job ? " set" : ""}`} {...{ name: "tuck" }}>
          <summary>{JOBS.find((j) => j.id === job)?.label ?? "What are you running?"}</summary>
          <div className="tuck-pop jobs">
          <div onClick={shut}>
            {JOBS.map((j) => (
              <button key={j.id} aria-pressed={job === j.id} onClick={() => setJob(job === j.id ? "" : j.id)}>
                {j.label}
              </button>
            ))}
          </div>
          </div>
        </details>
        <details className={`tuck${task ? " set" : ""}`} {...{ name: "tuck" }}>
          <summary>{task ? `${task.label}${amount ? `, ${amount.toLocaleString("en-US")}` : ""}` : "How big is the job?"}</summary>
          <div className="tuck-pop jobs sizeup">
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
        </details>
        </div>
        {hits.map((h) => (
          <p key={h} className="hitline" role="status">
            {h}
          </p>
        ))}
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
                <i className="tvset" aria-hidden="true" />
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
                      {o.countries?.length ? <i className="where"> {placesLine(o.countries)}</i> : null}
                    </span>
                  )}
                  <div className="meta">
                    {(o.history?.length ?? 0) >= 24 && o.usdPerHour <= Math.min(...o.history!) && Math.max(...o.history!) - Math.min(...o.history!) >= 0.005 && <i className="fit low">Lowest this week</i>}
                  </div>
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
        <SoldOutList />
      </section>

      {picks.length > 0 && !table && !picked && (
        <div className="tray" role="region" aria-label="Cards to compare">
          <span>{picks.map((o) => o.name).join(" vs ")}</span>
          <button className="pill ghost" onClick={() => setCmp([])}>
            Clear
          </button>
          <button className="pill" disabled={picks.length < 2} onClick={() => setTable(true)}>
            {picks.length < 2 ? "Pick one more" : "Compare"}
          </button>
        </div>
      )}

      {table && (
        <div className="veil" role="dialog" aria-modal="true" aria-label="Compare cards" onClick={(e) => e.target === e.currentTarget && setTable(false)}>
          <div className="box modal versus">
            <div className="box-head">
              <h2>Side by side</h2>
            </div>
            <div className="body">
              <table>
                <thead>
                  <tr>
                    <td />
                    {picks.map((o) => (
                      <th key={keyOf(o)} scope="col">
                        {o.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      ["Price an hour", (o: Offer) => money(o.usdPerHour), (o: Offer) => -o.usdPerHour],
                      ["Price a minute", (o: Offer) => `$${(o.usdPerHour / 60).toFixed(4)}`, null],
                      ["GPU memory", (o: Offer) => `${o.memoryGb} GB`, (o: Offer) => o.memoryGb],
                      ["Cost per GB an hour", (o: Offer) => `$${(o.usdPerHour / o.memoryGb).toFixed(3)}`, (o: Offer) => -o.usdPerHour / o.memoryGb],
                      ["Free right now", (o: Offer) => String(o.available), (o: Offer) => o.available],
                      ["Good for", (o: Offer) => goodFor(o.memoryGb), null],
                      ...(sized
                        ? ([
                            [`Time for ${amount.toLocaleString("en-US")} ${task!.unit}`, (o: Offer) => { const e = estimate(task!, amount, o.model, o.memoryGb, o.usdPerHour); return e ? `About ${took(e.seconds)}` : "Can't run it"; }, (o: Offer) => -(estimate(task!, amount, o.model, o.memoryGb, o.usdPerHour)?.seconds ?? Infinity)],
                            ["Cost for the job", (o: Offer) => { const e = estimate(task!, amount, o.model, o.memoryGb, o.usdPerHour); return e ? `About ${cost(e.usd)}` : "-"; }, (o: Offer) => -(estimate(task!, amount, o.model, o.memoryGb, o.usdPerHour)?.usd ?? Infinity)],
                          ] as const)
                        : []),
                    ] as readonly (readonly [string, (o: Offer) => string, ((o: Offer) => number) | null])[]
                  ).map(([label, show, score]) => {
                    const best = score ? Math.max(...picks.map(score)) : null;
                    const tie = score ? picks.every((o) => score(o) === best) : true;
                    return (
                      <tr key={label}>
                        <th scope="row">{label}</th>
                        {picks.map((o) => (
                          <td key={keyOf(o)} className={score && !tie && score(o) === best ? "win" : undefined}>
                            {show(o)}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                  <tr>
                    <td />
                    {picks.map((o) => (
                      <td key={keyOf(o)}>
                        <button
                          className="pill"
                          onClick={() => {
                            setTable(false);
                            setInit({});
                            setPicked(o);
                          }}
                        >
                          Rent
                        </button>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
              <button className="pill ghost" onClick={() => setTable(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {picked && <Order offer={picked} init={init} onClose={() => setPicked(null)} onSave={(s) => { const next = [s, ...saved.filter((x) => x.name !== s.name)].slice(0, 12); setSaved(next); writeSaved(next); }} />}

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

function Order({ offer, onClose, init, onSave }: { offer: Offer; onClose: () => void; init?: { setup?: SetupId; count?: number; capId?: string; hf?: string }; onSave?: (s: Saved) => void }) {
  const [setup, setSetup] = useState<SetupId>(init?.setup ?? "jupyter");
  const [count, setCount] = useState(Math.min(init?.count ?? 1, Math.min(offer.available, 8)));
  const [budget, setBudget] = useState(5);
  // Safe by default: a 1-hour stop and idle stop at 30 minutes, so nobody burns credit overnight by accident.
  const [capId, setCapId] = useState(CAPS.some((c) => c.id === init?.capId) ? init!.capId! : "m60");
  const [busyNow, setBusyNow] = useState(false);
  useEffect(() => {
    fetch("/api/capacity").then((r) => r.json()).then((d) => setBusyNow(!!d.busy)).catch(() => {});
  }, []);
  const [idle, setIdle] = useState<number | null>(null);
  const [hf, setHf] = useState(init?.hf ?? "");
  const [mode, setMode] = useState<ModelMode>("chat");
  const [fit, setFit] = useState<{ plan?: ModelPlan; error?: string; checking?: boolean }>({});
  // Check the pasted model against this card as the customer types.
  useEffect(() => {
    if (setup !== "model") return;
    const repo = repoOf(hf);
    if (!repo) return void setFit(hf.trim() ? { error: "Paste a link like huggingface.co/owner/model." } : {});
    setFit({ checking: true });
    const t = setTimeout(async () => {
      const r = await fetch(`/api/hf?model=${encodeURIComponent(repo)}&mode=${mode}&gb=${offer.memoryGb}&count=${count}`).then((x) => x.json()).catch(() => null);
      setFit(r?.ok ? { plan: r.plan } : { error: r?.error ?? "We couldn't check that model. Try again." });
    }, 450);
    return () => clearTimeout(t);
  }, [hf, mode, setup, offer.memoryGb, count]);
  const [region, setRegion] = useState<RegionId | "any">("any");
  const regions = (offer.regions ?? []).filter((r): r is RegionId => r in REGIONS);
  const [image, setImage] = useState("");
  const [port, setPort] = useState("");
  const [sshKey, setSshKey] = useState("");
  const [label, setLabel] = useState("");
  const [kept, setKept] = useState(false);
  const [bid, setBid] = useState(() => (Math.max(0.01, Math.floor(offer.usdPerHour * 90) / 100)).toFixed(2));
  const [runFor, setRunFor] = useState(60);
  const [waitHours, setWaitHours] = useState(24);
  const [placing, setPlacing] = useState(false);
  const [placed, setPlaced] = useState("");
  const method: PayMethod = "USDG";
  const [paying, setPaying] = useState(false);
  useModal(onClose, !paying);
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
      const r = await fetch("/api/machines", { method: "POST", body: JSON.stringify({ model: offer.model, memoryGb: offer.memoryGb, count, setup, capMinutes: cap.minutes, capUsd: cap.usd, idleMinutes: idle, region: region === "any" ? null : region, ...(setup === "model" ? { hf: hf.trim(), mode } : {}), ...(setup === "custom" ? { image: image.trim(), port: Number(port) } : {}), ...(setup === "ubuntu-ssh" ? { sshKey: sshKey.trim() } : {}), ...(useSecrets.length ? { secrets: useSecrets } : {}), ...(wsPick.trim() ? { workspace: wsPick.trim() } : {}), ...(recoverOn ? { autoRecover: true } : {}) }) });
      if (r.ok) return void (window.location.href = "/machines");
      setMsg((await r.json().catch(() => ({}))).error ?? "The machine couldn't be started. Try again.");
    } catch {
      setMsg("We couldn't reach the server. Check your connection and try again.");
    }
    setStarting(false);
  }
  const [useSecrets, setUseSecrets] = useState<string[]>([]);
  const [wsPick, setWsPick] = useState("");
  const [recoverOn, setRecoverOn] = useState(false);
  // A schedule: the same order, started on set days at a set time.
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [at, setAt] = useState("02:00");
  const [runEvery, setRunEvery] = useState(180);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState("");
  const tzName = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";
  async function schedule() {
    setSaving(true);
    setSaved("");
    setMsg("");
    const [hh, mm] = at.split(":").map(Number);
    try {
      const r = await fetch("/api/schedules", { method: "POST", body: JSON.stringify({ model: offer.model, memoryGb: offer.memoryGb, count, setup, gpu: offer.name, idleMinutes: idle, region: region === "any" ? null : region, ...(setup === "model" ? { hf: hf.trim(), mode } : {}), ...(setup === "custom" ? { image: image.trim(), port: Number(port) } : {}), ...(setup === "ubuntu-ssh" ? { sshKey: sshKey.trim() } : {}), ...(useSecrets.length ? { secrets: useSecrets } : {}), ...(wsPick.trim() ? { workspace: wsPick.trim() } : {}), ...(recoverOn ? { autoRecover: true } : {}), days, startMinute: hh * 60 + mm, tz: tzName, runMinutes: runEvery }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) setSaved(`Saved. ${d.schedule?.nextRunAt ? `The first run is ${new Date(d.schedule.nextRunAt).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}.` : ""}`);
      else setMsg(d.error ?? "The schedule couldn't be saved. Try again.");
    } catch {
      setMsg("We couldn't reach the server. Check your connection and try again.");
    }
    setSaving(false);
  }
  const bidUsd = Math.round((Number(bid) || 0) * 100) / 100;
  const canOrder = ORDER_SETUPS.includes(setup);
  async function place() {
    setPlacing(true);
    setPlaced("");
    setMsg("");
    try {
      const r = await fetch("/api/orders", { method: "POST", body: JSON.stringify({ model: offer.model, memoryGb: offer.memoryGb, setup, maxUsd: bidUsd, minutes: runFor, validHours: waitHours }) });
      if (r.ok) setPlaced(bidUsd >= offer.usdPerHour ? "Order placed. The price is already there, so it'll start within a few minutes." : `Order placed. We'll rent it the moment the price reaches ${money(bidUsd)}.`);
      else setMsg((await r.json().catch(() => ({}))).error ?? "The order couldn't be placed. Try again.");
    } catch {
      setMsg("We couldn't reach the server. Check your connection and try again.");
    }
    setPlacing(false);
  }
  // $VVET holders pay 20% less. The server reads the balance again when the machine starts.
  const hold = !!a.acct?.holder?.on;
  const off = a.acct?.holder?.off ?? 0.2;
  const listHour = Math.round(offer.usdPerHour * count * 100) / 100;
  const holderHour = Math.round(offer.usdPerHour * count * (1 - off) * 10000) / 10000;
  const perHour = hold ? holderHour : listHour;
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
            <b>{fine(perHour)}</b>
            <span>
              {hold && <s className="was">{money(listHour)}</s>}
              an hour, billed by the second
              <br />
              {offer.memoryGb * count} GB of GPU memory
            </span>
          </div>
          {hold ? (
            <p className="holdline on">{`Holder price. You hold at least ${(a.acct!.holder!.min / 1e6).toLocaleString("en-US")} million $VVET, so you pay ${Math.round(off * 100)}% less.`}</p>
          ) : a.acct?.holder ? (
            <p className="holdline">
              {`Wallets holding ${(a.acct.holder.min / 1e6).toLocaleString("en-US")} million $VVET pay ${fine(holderHour)} an hour.`} <a href="/vvet">About $VVET</a>
            </p>
          ) : null}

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

          <p className="fine" style={{ margin: "10px 0 0" }}>
            {SETUPS[setup].blurb} Ready in {SETUP_ETA[setup].text}.
          </p>
          {setup === "custom" && (
            <div className="opts keep" style={{ marginTop: 10 }}>
              <input type="text" maxLength={200} placeholder="Image, like ghcr.io/you/app:latest" aria-label="Docker image" value={image} onChange={(e) => setImage(e.target.value)} />
              <input type="number" min={1} max={65535} placeholder="Port" aria-label="The port your app listens on" style={{ flex: "0 0 92px" }} value={port} onChange={(e) => setPort(e.target.value)} />
            </div>
          )}
          {setup === "model" && (
            <>
              <div className="opts keep" style={{ marginTop: 10 }}>
                <input type="text" maxLength={300} placeholder="huggingface.co/owner/model" aria-label="A Hugging Face model link" value={hf} onChange={(e) => setHf(e.target.value)} />
              </div>
              <div className="opts" style={{ marginTop: 8 }}>
                <button aria-pressed={mode === "chat"} onClick={() => setMode("chat")}>
                  Chat page
                </button>
                <button aria-pressed={mode === "api"} onClick={() => setMode("api")}>
                  API
                </button>
              </div>
              <p className="fine" style={{ margin: "10px 0 0" }}>
                {fit.checking
                  ? "Checking the model."
                  : fit.error
                    ? fit.error
                    : fit.plan
                      ? `It fits. The machine downloads ${fit.plan.downloadGb} GB${fit.plan.tag ? ` (${fit.plan.tag})` : ""} and needs about ${fit.plan.needGb} of the card's ${offer.memoryGb * count} GB. ${mode === "chat" ? "The chat page opens first and the model shows up when its download finishes. The meter runs while it downloads." : "The API answers once the model is loaded. You aren't charged until then."}`
                      : mode === "chat"
                        ? "Any public model with a GGUF file. You get a chat page with the model loaded."
                        : "Any public model with safetensors weights. You get an OpenAI-style address and a key."}
              </p>
            </>
          )}
          {setup === "ubuntu-ssh" && (
            <div className="opts keep" style={{ marginTop: 10 }}>
              <input type="text" maxLength={1400} placeholder="Your public key, starting ssh-ed25519 or ssh-rsa" aria-label="Your public SSH key" value={sshKey} onChange={(e) => setSshKey(e.target.value)} />
            </div>
          )}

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

          <details className="more">
            <summary>More options <span>Idle stop {idle ? `after ${idle >= 60 ? "1 hour" : `${idle} min`}` : "off"}, {region === "any" ? "anywhere" : REGIONS[region]}</span></summary>

          <h4>Stop it when it sits idle?</h4>
          <div className="opts">
            {([[null, "No"], [15, "After 15 min"], [30, "After 30 min"], [60, "After 1 hour"]] as const).map(([m, l]) => (
              <button key={l} aria-pressed={idle === m} onClick={() => setIdle(m)}>
                {l}
              </button>
            ))}
          </div>
          <p className="fine" style={{ margin: "10px 0 0" }}>
            {idle
              ? `We check the GPU every few minutes. Once it has stayed under 5% use for ${idle >= 60 ? "an hour" : `${idle} minutes`}, the machine stops, so a forgotten machine doesn't run all night.`
              : "Leave it on No if you'll be reading or typing for long stretches between jobs."}
          </p>

          {regions.length > 1 && (
            <>
              <h4>Where should it be?</h4>
              <div className="opts">
                <button aria-pressed={region === "any"} onClick={() => setRegion("any")}>
                  Anywhere
                </button>
                {regions.map((r) => (
                  <button key={r} aria-pressed={region === r} onClick={() => setRegion(r)}>
                    {REGIONS[r]}
                  </button>
                ))}
              </div>
              <p className="fine" style={{ margin: "10px 0 0" }}>
                {region === "any" ? `Anywhere starts fastest. ${placesLine(offer.countries)}` : `We only take an offer from a provider in ${REGIONS[region]}. If none offers in a few minutes, it's cancelled and you aren't charged.`}
              </p>
            </>
          )}

          <h4>If the provider goes down</h4>
          <div className="opts">
            <button aria-pressed={!recoverOn} onClick={() => setRecoverOn(false)}>Just stop</button>
            <button aria-pressed={recoverOn} onClick={() => setRecoverOn(true)}>Restart it elsewhere</button>
          </div>
          <p className="fine" style={{ margin: "10px 0 0" }}>
            {recoverOn ? "If the provider drops this machine, Velvet starts the same setup on another provider with whatever is left of your limit, up to twice. Pair it with a workspace and your files come back from the last save, made every 30 minutes and when it stops." : "Providers rarely drop a machine. If one does, billing stops and nothing else happens."}
          </p>

          {a.acct && (
            <>
              <h4>Workspace</h4>
              <div className="opts" role="group" aria-label="Workspace">
                <button aria-pressed={!wsPick} onClick={() => setWsPick("")}>None</button>
                {(a.acct.workspaces ?? []).map((w) => (
                  <button key={w.name} aria-pressed={wsPick === w.name} onClick={() => setWsPick(w.name)}>
                    {w.name}
                  </button>
                ))}
                <input type="text" maxLength={40} placeholder="New workspace" aria-label="New workspace name" value={(a.acct.workspaces ?? []).some((w) => w.name === wsPick) ? "" : wsPick} onChange={(e) => setWsPick(e.target.value)} />
              </div>
              <p className="fine" style={{ margin: "10px 0 0" }}>
                {wsPick ? `${(a.acct.workspaces ?? []).find((w) => w.name === wsPick)?.saved ? `${wsPick} is copied in once the machine is up and saved again when it stops` : `${wsPick} starts empty and is saved when the machine stops`}, so you can pick up on any GPU next time.` : "Your files, models and settings, carried from one machine to the next."} <a href="/workspaces">Workspaces</a>
              </p>
            </>
          )}

          {(a.acct?.secretNames?.length ?? 0) > 0 && (
            <>
              <h4>Load your secrets</h4>
              <div className="opts" role="group" aria-label="Secrets to load">
                {a.acct!.secretNames!.map((n) => (
                  <button key={n} className="mono" aria-pressed={useSecrets.includes(n)} onClick={() => setUseSecrets((x) => (x.includes(n) ? x.filter((y) => y !== n) : [...x, n]))}>
                    {n}
                  </button>
                ))}
              </div>
              <p className="fine" style={{ margin: "10px 0 0" }}>
                {useSecrets.length ? `${useSecrets.join(", ")} will be set on the machine.` : "Tap any to set it as an environment variable on the machine."} <a href="/secrets">Manage secrets</a>
              </p>
            </>
          )}

          <h4>Or name your price</h4>
          {canOrder ? (
            <>
              <div className="opts keep bid">
                <label>
                  <span>$</span>
                  <input type="number" min={0.01} max={100} step={0.01} aria-label="The most you'll pay per hour, in dollars" value={bid} onChange={(e) => { setBid(e.target.value); setPlaced(""); }} />
                  <span>an hour</span>
                </label>
                <button className="go" disabled={placing || !a.acct || !(bidUsd >= 0.01 && bidUsd <= 100)} onClick={place}>
                  {placing ? "Placing" : "Place order"}
                </button>
              </div>
              <div className="opts" style={{ marginTop: 8 }}>
                {[[30, "Run 30 minutes"], [60, "Run 1 hour"], [240, "Run 4 hours"]].map(([m, l]) => (
                  <button key={m} aria-pressed={runFor === m} onClick={() => setRunFor(m as number)}>
                    {l}
                  </button>
                ))}
              </div>
              <div className="opts" style={{ marginTop: 8 }}>
                {[[24, "Wait up to a day"], [168, "Wait up to a week"]].map(([h, l]) => (
                  <button key={h} aria-pressed={waitHours === h} onClick={() => setWaitHours(h as number)}>
                    {l}
                  </button>
                ))}
              </div>
              <p className="fine" style={{ margin: "10px 0 0" }}>
                {placed ? (
                  <>
                    {placed} <a href="/machines">See your orders</a>
                  </>
                ) : (
                  <>
                    It's {money(offer.usdPerHour)} now. We rent one card for you the first time the price is {money(bidUsd)} or less, at whatever the price is then, and stop it after {runFor >= 60 ? `${runFor / 60} hour${runFor === 60 ? "" : "s"}` : `${runFor} minutes`}. The most it can cost is {money((bidUsd * runFor) / 60)}. Nothing is charged while you wait.{!a.acct ? " Sign in below to place it." : ""}
                  </>
                )}
              </p>
            </>
          ) : (
            <p className="fine" style={{ margin: "10px 0 0" }}>
              Orders that wait for a price work with Jupyter notebook, Browser desktop, ComfyUI and Open WebUI chat.
            </p>
          )}

          <h4>Or run it on a schedule</h4>
          <div className="opts days" role="group" aria-label="Days to run">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d, i) => (
              <button key={d} aria-pressed={days.includes(i)} onClick={() => { setDays((x) => (x.includes(i) ? x.filter((y) => y !== i) : [...x, i])); setSaved(""); }}>
                {d}
              </button>
            ))}
          </div>
          <div className="opts keep bid" style={{ marginTop: 8 }}>
            <label>
              <span>At</span>
              <input type="time" aria-label="Start time" value={at} onChange={(e) => { setAt(e.target.value); setSaved(""); }} />
            </label>
            <button className="go" disabled={saving || !a.acct || !days.length || !at || (setup === "model" && !fit.plan)} onClick={schedule}>
              {saving ? "Saving" : "Save schedule"}
            </button>
          </div>
          <div className="opts" style={{ marginTop: 8 }}>
            {[[60, "Run 1 hour"], [180, "Run 3 hours"], [480, "Run 8 hours"]].map(([m, l]) => (
              <button key={m} aria-pressed={runEvery === m} onClick={() => { setRunEvery(m as number); setSaved(""); }}>
                {l}
              </button>
            ))}
          </div>
          <p className="fine" style={{ margin: "10px 0 0" }}>
            {saved ? (
              <>
                {saved} <a href="/schedules">See your schedules</a>
              </>
            ) : (
              <>
                {`Starts on the days you pick at ${at || "the time you pick"}, your time (${tzName}), and stops after ${runEvery / 60} hour${runEvery === 60 ? "" : "s"}. Each run costs about ${money((perHour * runEvery) / 60)} from your credit at that day's price. If you're short on credit or none are free, that run is skipped.`}
                {!a.acct ? " Sign in below to save one." : ""}
              </>
            )}
          </p>

          {onSave && (
            <>
              <h4>Use this setup again?</h4>
              <div className="opts keep">
                <input type="text" maxLength={32} placeholder={`${offer.name}, ${SETUPS[setup].name}`} aria-label="A name for this setup" value={label} onChange={(e) => { setLabel(e.target.value); setKept(false); }} />
                <button
                  aria-pressed={kept}
                  onClick={() => {
                    onSave({ name: label.trim() || `${offer.name}, ${SETUPS[setup].name}`, model: offer.model, memoryGb: offer.memoryGb, setup, count, capId });
                    setKept(true);
                  }}
                >
                  {kept ? "Saved" : "Save setup"}
                </button>
              </div>
              <p className="fine" style={{ margin: "10px 0 0" }}>
                Saved setups show at the top of the marketplace in this browser. One tap reopens this exact order.
              </p>
            </>
          )}

          </details>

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
            {empty ? "Add any amount to start." : `${money(budget)} runs this for about ${span(hours)}.`} Pay in USDG, NVDA, AMD or 13 other compute stocks on Robinhood Chain. Stop any time and keep what's left.
          </p>

          {a.acct && (
            <p className="have">
              You have <b>{money(credit)}</b> of credit{credit > 0 ? `, enough for about ${span(credit / perHour)} on this.` : "."}
            </p>
          )}
          {busyNow && <p className="err">Velvet is busy right now and can't start new machines. Try again in a few minutes. Nothing will be charged.</p>}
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
              <button className="btn" disabled={starting || (setup === "model" && !fit.plan) || busyNow} onClick={start}>
                {starting ? "Starting" : "Start machine"}
              </button>
              <button className="btn alt" disabled={empty} onClick={() => setPaying(true)}>
                Add {money(budget)} more credit
              </button>
            </>
          ) : (
            <button className="btn" disabled={empty} onClick={() => setPaying(true)}>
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
