"use client";

import { useEffect, useRef, useState } from "react";
import { VRAM_BONUS, gpuHours, monthlyVram, monthlyYieldUsd } from "@/lib/vram";
import { useOffers, type Offer } from "./Live";

const FALLBACK: Offer[] = [{ model: "rtx3090", name: "RTX 3090", memoryGb: 24, available: 0, usdPerHour: 0.2 }];
const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

// The cheapest, a middle one and the biggest, so the meter has range.
function picks(offers: Offer[]): Offer[] {
  const byPrice = [...offers].sort((a, b) => a.usdPerHour - b.usdPerHour);
  if (byPrice.length <= 3) return byPrice;
  return [byPrice[0], byPrice[Math.floor(byPrice.length / 2)], byPrice[byPrice.length - 1]];
}

// Numbers that tick without the text around them shifting: each digit gets
// the same width whatever it is.
function Digits({ text }: { text: string }) {
  return (
    <>
      {[...text].map((c, i) => (
        <span key={i} className={/\d/.test(c) ? "d" : undefined}>
          {c}
        </span>
      ))}
    </>
  );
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
      <div className="lp-time"><Digits text={clock(secs)} /></div>
      <p>
        On {/^[AEFHILMNORSX]/.test(gpu.name) ? "an" : "a"} {gpu.name}, that would have cost
      </p>
      <div className="lp-cost"><Digits text={`$${cost.toFixed(4)}`} /></div>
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
    <ul className="lp-sets">
      {rows.map((o) => (
        <li key={`${o.model}-${o.memoryGb}`}>
          <a href={`/market?gpu=${o.model}`}>
            <div className="set-scr">
              <em>
                <CountUp to={o.usdPerHour} />
              </em>
              <small>an hour</small>
            </div>
            <b>
              <i className={o.available > 0 ? "on" : undefined} />
              {o.name}
            </b>
            <span>{o.memoryGb} GB of GPU memory</span>
            <span>${(o.usdPerHour / 3600).toFixed(5)} a second</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

// True once the element has scrolled into view.
function useSeen<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && (setSeen(true), io.disconnect()), { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return { ref, seen };
}

// A dollar amount that counts up the first time it's seen.
function CountUp({ to }: { to: number }) {
  const { ref, seen } = useSeen<HTMLSpanElement>();
  const [v, setV] = useState(to);
  useEffect(() => {
    if (!seen || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t0 = performance.now();
    let f = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / 900);
      setV(to * (1 - Math.pow(1 - k, 3)));
      if (k < 1) f = requestAnimationFrame(tick);
    };
    f = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(f);
  }, [seen, to]);
  return <span ref={ref}>${v.toFixed(2)}</span>;
}

// Turns on the scroll-in animations: anything marked data-rv fades up the
// first time it comes into view. Without this script the page just shows.
export function Reveal() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = document.querySelector(".lp");
    if (!root) return;
    root.classList.add("rv-on");
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && (e.target.classList.add("in"), io.unobserve(e.target))),
      { threshold: 0.15, rootMargin: "0px 0px -8% 0px" },
    );
    root.querySelectorAll("[data-rv]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return null;
}

const pad = (n: number) => String(n).padStart(2, "0");

// The three steps, acted out one after another on a loop.
export function Steps() {
  const { ref, seen } = useSeen<HTMLOListElement>();
  const [step, setStep] = useState(0);
  const [t, setT] = useState(9);

  useEffect(() => {
    if (!seen) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setStep(-1);
    const t0 = Date.now();
    const id = setInterval(() => {
      const e = (Date.now() - t0) / 1000;
      setStep(Math.floor(e / 3.4) % 3);
      setT(e % 3.4);
    }, 80);
    return () => clearInterval(id);
  }, [seen]);

  const on = (i: number) => step === i;
  // The panels rise in once, when first seen, and then stay.
  const cls = (i: number) => `rise${seen ? " in" : ""}${on(i) ? " on" : ""}`;
  const k = Math.min(1, t / 1.3); // how far through the first part of the step
  const amount = on(0) ? k : 1;
  const found = !on(1) || t > 2;
  const secs = on(2) ? t * 20 : 68;

  return (
    <ol className="lp-how" ref={ref}>
      <li className={cls(0)} style={{ ["--d" as string]: "0s" }}>
        <div className="vig" aria-hidden="true">
          <div className="v-amount">
            <b>${amount.toFixed(2)}</b>
            <span>USDG</span>
          </div>
          <div className={`v-btn${on(0) && t > 1.5 ? " hit" : ""}`}>{on(0) && t > 1.7 ? "Credit added" : "Add credit"}</div>
        </div>
        <h3>Add credit</h3>
        <p>Connect a wallet and add any amount of USDG. A dollar is enough to try it.</p>
      </li>
      <li className={cls(1)} style={{ ["--d" as string]: "0.12s" }}>
        <div className="vig" aria-hidden="true">
          <div className={`v-row${!on(1) || t > 0.7 ? " on" : ""}`}>
            <span>RTX 3090</span>
            <b>$0.20</b>
          </div>
          <div className={`v-row${on(1) && t <= 0.7 ? " on" : ""}`}>
            <span>A100</span>
            <b>$2.07</b>
          </div>
          <div className="v-status">
            {found ? <i className="v-tick" /> : <i className="v-spin" />}
            {found ? "Provider found" : "Finding a provider"}
          </div>
        </div>
        <h3>Start</h3>
        <p>Pick a GPU and what should be on it. A provider takes the order and loads it.</p>
      </li>
      <li className={cls(2)} style={{ ["--d" as string]: "0.24s" }}>
        <div className="vig" aria-hidden="true">
          <div className="v-run">
            <i />
            Running
            <span>
              00:{pad(Math.floor(secs / 60))}:{pad(Math.floor(secs % 60))}
            </span>
          </div>
          <div className="v-cost">${((secs * 0.2) / 3600).toFixed(4)}</div>
          <div className="v-btn">Open Jupyter</div>
        </div>
        <h3>Open</h3>
        <p>Open the link and you're in, with the card attached. Press Stop when you're done and keep the credit you didn't use.</p>
      </li>
    </ol>
  );
}

// A number that glides to its new value when it changes.
function useGlide(target: number) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setV(target);
    const a = from.current;
    const t0 = performance.now();
    let f = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - t0) / 350);
      const x = a + (target - a) * (1 - Math.pow(1 - k, 3));
      from.current = x;
      setV(x);
      if (k < 1) f = requestAnimationFrame(tick);
    };
    f = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(f);
  }, [target]);
  return v;
}

// The deposit slider moves in bigger steps as the amount grows, so small
// deposits are as easy to set as large ones.
const MIN = 500;
const MAX = 100000;
const toDeposit = (t: number) => {
  const raw = MIN * Math.pow(MAX / MIN, t);
  const step = raw < 2000 ? 100 : raw < 10000 ? 500 : raw < 30000 ? 1000 : 5000;
  return Math.min(MAX, Math.max(MIN, Math.round(raw / step) * step));
};
const toT = (d: number) => Math.log(d / MIN) / Math.log(MAX / MIN);
const MARKS = [500, 1000, 5000, 10000, 25000, 100000];
const short = (n: number) => (n >= 1000 ? `$${n / 1000}k` : `$${n}`);
const HOURS_IN_MONTH = 730;
const DAY_COLOURS = ["#e6e619", "#19e0e6", "#2ee02e", "#e619d2", "#e62222", "#2222d6", "#c9c9c9"];

// vRAM calculator: how much GPU time the interest on a USDG deposit pays for.
export function YieldCalc() {
  const { offers } = useOffers();
  // The slider keeps its own position, so dragging and arrow keys always move it.
  const [pos, setPos] = useState(() => Math.round(toT(5000) * 1000));
  const deposit = toDeposit(pos / 1000);
  const setDeposit = (d: number) => setPos(Math.round(toT(d) * 1000));
  const [rate, setRate] = useState(7);
  const [pick, setPick] = useState(0);

  const cheapest = (min: number) => offers?.filter((o) => o.memoryGb >= min).sort((a, b) => a.usdPerHour - b.usdPerHour)[0];
  const cards = [cheapest(24), cheapest(80), offers?.find((o) => o.model === "h100")].filter((o, i, all): o is Offer => !!o && all.findIndex((x) => x?.model === o.model && x?.memoryGb === o.memoryGb) === i);
  const card = cards[Math.min(pick, cards.length - 1)] ?? FALLBACK[0];

  const interest = monthlyYieldUsd(deposit, rate);
  const vram = monthlyVram(deposit, rate);
  const hours = gpuHours(vram, card.usdPerHour);
  const shownHours = useGlide(hours);
  // The month as thirty days: how many of them this GPU could run around the clock.
  const days = Math.min(30, hours / (HOURS_IN_MONTH / 30));
  const shownDays = useGlide(days);
  const daysText = days >= 30 ? "All 30 days" : `${days < 10 ? days.toFixed(1) : Math.round(days)} ${days === 1 ? "day" : "days"}`;
  const perDay = hours / 30.4;

  return (
    <div className="lp-yc">
      <div className="yc-top">
        <div>
          <span>You deposit</span>
          <b>${deposit.toLocaleString("en-US")}</b>
        </div>
        <div className="yc-rate">
          <span>earning</span>
          <div>
            <button aria-label="Lower the rate" disabled={rate <= 1} onClick={() => setRate(Math.max(1, rate - 0.5))}>
              −
            </button>
            <b>{rate}%</b>
            <button aria-label="Raise the rate" disabled={rate >= 12} onClick={() => setRate(Math.min(12, rate + 0.5))}>
              +
            </button>
          </div>
          <span>a year</span>
        </div>
      </div>

      <div className="yc-slide" style={{ ["--p" as string]: `${pos / 10}%` }}>
        <input
          type="range"
          min={0}
          max={1000}
          step={5}
          value={pos}
          onChange={(e) => setPos(Number(e.target.value))}
          aria-label="How much USDG you deposit"
          aria-valuetext={`$${deposit.toLocaleString("en-US")}`}
        />
        <div className="yc-marks">
          {MARKS.map((m) => (
            <button key={m} style={{ left: `${toT(m) * 100}%` }} aria-pressed={deposit === m} onClick={() => setDeposit(m)}>
              {short(m)}
            </button>
          ))}
        </div>
      </div>

      <div className="yc-out">
        <div className="yc-result">
          <span>That pays for</span>
          <b>
            {Math.round(shownHours).toLocaleString("en-US")} <i>hours</i>
          </b>
          <span>
            a month on {/^[AEFHILMNORSX]/.test(card.name) ? "an" : "a"} {card.name}
            {hours >= 30 ? `, about ${perDay >= 23.5 ? "all day" : `${perDay.toFixed(1)} hours a day`}` : ""}
          </span>
        </div>
        {cards.length > 1 && (
          <div className="yc-tabs" role="group" aria-label="Which GPU">
            {cards.map((c, i) => (
              <button key={`${c.model}-${c.memoryGb}`} aria-pressed={card === c} onClick={() => setPick(i)}>
                {c.name}
                <span>${c.usdPerHour.toFixed(2)}/hr</span>
              </button>
            ))}
          </div>
        )}
        <div className="yc-ruler" role="img" aria-label={`${daysText} of nonstop GPU time every month`}>
          <div className="track">
            <i style={{ width: `${(shownDays / 30) * 100}%` }} />
            <b style={{ left: `${(shownDays / 30) * 100}%` }} className={shownDays > 22 ? "flip" : undefined}>
              {daysText} nonstop
            </b>
          </div>
          <div className="weeks" aria-hidden="true">
            <span>Day 1</span>
            <span>1 week</span>
            <span>2 weeks</span>
            <span>3 weeks</span>
            <span>Full month</span>
          </div>
        </div>
      </div>

      <div className="yc-flow">
        <div>
          <span>Interest a month</span>
          <b>${interest.toFixed(2)}</b>
        </div>
        <i aria-hidden="true">×{VRAM_BONUS}</i>
        <div className="win">
          <span>Kept as vRAM</span>
          <b>${vram.toFixed(2)} of GPU time</b>
        </div>
      </div>
      <p className="yc-fine">Your ${deposit.toLocaleString("en-US")} stays yours and you can take it out any time. This is an example. Rates move and aren't guaranteed.</p>
    </div>
  );
}

// Seven bars on the test card, seven segments in a digit. Each segment of
// the big readout wears one of the bar colours.
const SEGS: { id: string; x: number; y: number; w: number; h: number; c: string }[] = [
  { id: "a", x: 23, y: 4, w: 54, h: 15, c: "#c9c9c9" },
  { id: "b", x: 81, y: 15, w: 15, h: 56, c: "#e6e619" },
  { id: "c", x: 81, y: 79, w: 15, h: 56, c: "#19e0e6" },
  { id: "d", x: 23, y: 131, w: 54, h: 15, c: "#2ee02e" },
  { id: "e", x: 4, y: 79, w: 15, h: 56, c: "#e619d2" },
  { id: "f", x: 4, y: 15, w: 15, h: 56, c: "#e62222" },
  { id: "g", x: 23, y: 67.5, w: 54, h: 15, c: "#2222d6" },
];
const LIT: Record<string, string> = { "0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc", "5": "afgcd", "6": "afgedc", "7": "abc", "8": "abcdefg", "9": "abcdfg" };

function Digit({ ch }: { ch: string }) {
  const lit = LIT[ch] ?? "";
  return (
    <svg viewBox="0 0 100 150" className="sseg" aria-hidden="true">
      {SEGS.map((s) => (
        <rect key={s.id} x={s.x} y={s.y} width={s.w} height={s.h} rx={7.5} className={lit.includes(s.id) ? "lit" : undefined} style={{ ["--c" as string]: s.c }} />
      ))}
    </svg>
  );
}

// The bottom band of the test card on the home page, used for four live numbers.
export function ScreenStrip() {
  const { offers } = useOffers();
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    const t0 = Date.now();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = setInterval(() => setSecs((Date.now() - t0) / 1000), still ? 1000 : 200);
    return () => clearInterval(t);
  }, []);
  const live = offers?.length ? offers : null;
  const gpu = [...(live ?? FALLBACK)].sort((a, b) => a.usdPerHour - b.usdPerHour)[0];
  const free = live ? live.reduce((n, o) => n + o.available, 0) : null;
  const an = /^[AEFHILMNORSX]/.test(gpu.name) ? "an" : "a";
  return (
    <div className="lp-strip">
      <div>
        <span>You've been on this page for</span>
        <b>{clock(secs)}</b>
      </div>
      <div>
        <span>
          On {an} {gpu.name}, that's
        </span>
        <b className="c">${((secs * gpu.usdPerHour) / 3600).toFixed(4)}</b>
      </div>
      <div>
        <span>Cheapest GPU right now</span>
        <b>
          ${gpu.usdPerHour.toFixed(2)} <small>an hour</small>
        </b>
      </div>
      <div>
        <span>{free == null ? "How you're billed" : "Free to rent right now"}</span>
        <b>{free == null ? "By the second" : `${free} ${free === 1 ? "GPU" : "GPUs"}`}</b>
      </div>
    </div>
  );
}

// Where the screen of the set in /tv.jpg sits, as fractions of the picture: top left, top right, bottom right, bottom left.
const TV_QUAD = [[0.13919, 0.16006], [0.73743, 0.1668], [0.73433, 0.75188], [0.14678, 0.7949]];
const TV_W = 400, TV_H = 300;
// The page meter, shown on the screen of an old set: how long you've been here and what that would have cost.
export function TvMeter() {
  const { offers } = useOffers();
  const [secs, setSecs] = useState(0);
  const [pick, setPick] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const [mat, setMat] = useState("");

  useEffect(() => {
    const t0 = Date.now();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = setInterval(() => setSecs((Date.now() - t0) / 1000), still ? 1000 : 200);
    return () => clearInterval(t);
  }, []);

  // Lay the words flat on the screen: work out the tilt that carries a plain box onto the screen's four corners.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      const w = el.offsetWidth, h = el.offsetHeight;
      const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = TV_QUAD.map(([x, y]) => [x * w, y * h]);
      const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
      const den = dx1 * dy2 - dx2 * dy1, g = (dx3 * dy2 - dx2 * dy3) / den, k = (dx1 * dy3 - dx3 * dy1) / den;
      const a = (x1 - x0 + g * x1) / TV_W, b = (x3 - x0 + k * x3) / TV_H, d = (y1 - y0 + g * y1) / TV_W, e = (y3 - y0 + k * y3) / TV_H;
      setMat(`matrix3d(${a},${d},0,${g / TV_W},${b},${e},0,${k / TV_H},0,0,1,0,${x0},${y0},0,1)`);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const list = picks(offers?.length ? offers : FALLBACK);
  const gpu = list[Math.min(pick, list.length - 1)];
  const cost = (secs * gpu.usdPerHour) / 3600;

  return (
    <div className="lp-tv">
      <div className="lp-tv-set" ref={box}>
        <img src="/tv.jpg" alt="" width={1200} height={900} />
        <div className="lp-tv-scr" style={{ transform: mat || undefined, opacity: mat ? 1 : 0 }}>
          <p>You've been on this page for</p>
          <b>{clock(secs)}</b>
          <p>
            On {/^[AEFHILMNORSX]/.test(gpu.name) ? "an" : "a"} {gpu.name}, that's
          </p>
          <b>${cost.toFixed(4)}</b>
        </div>
      </div>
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


// The hero: the cost of the visitor's own time on the page, in giant digits.
export function Readout({ bare = false }: { bare?: boolean }) {
  const { offers } = useOffers();
  const [secs, setSecs] = useState(0);
  const [pick, setPick] = useState(0);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    const t0 = Date.now();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = setInterval(() => setSecs((Date.now() - t0) / 1000), still ? 1000 : 90);
    // Like a real display, every segment lights for a moment before it starts counting.
    const b = setTimeout(() => setBooting(false), still ? 0 : 2300);
    return () => (clearInterval(t), clearTimeout(b));
  }, []);

  const list = picks(offers?.length ? offers : FALLBACK);
  const gpu = list[Math.min(pick, list.length - 1)];
  const cost = (secs * gpu.usdPerHour) / 3600;
  const text = booting ? "8.88888" : cost.toFixed(5);

  return (
    <div className="lp-read">
      {!bare && (
        <div className="lp-digits" role="img" aria-label={`$${cost.toFixed(5)}`}>
          <span className="cur">$</span>
          {[...text].map((ch, i) => (ch === "." ? <i key={i} className="pt" /> : <Digit key={i} ch={ch} />))}
        </div>
      )}
      <div className="lp-read-foot">
        <p>
          You've been on this page for <b>{clock(secs)}</b>. On {/^[AEFHILMNORSX]/.test(gpu.name) ? "an" : "a"} {gpu.name}, that's {bare ? <b>${cost.toFixed(4)}</b> : "what it would have cost"}.
        </p>
        <div className="lp-picks" role="group" aria-label="Choose a GPU for the meter">
          {list.map((o, i) => (
            <button key={`${o.model}-${o.memoryGb}`} aria-pressed={i === pick} onClick={() => setPick(i)}>
              {o.name}
              <span>${o.usdPerHour.toFixed(2)} an hour</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
