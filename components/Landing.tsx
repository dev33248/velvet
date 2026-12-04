"use client";

import { useEffect, useRef, useState } from "react";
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
    <div className="lp-board">
      <div className="lp-board-head" aria-hidden="true">
        <span>GPU</span>
        <span>GPU memory</span>
        <span>A second</span>
        <span>An hour</span>
      </div>
      <ul>
        {rows.map((o) => (
          <li key={`${o.model}-${o.memoryGb}`}>
            <a href={`/market?gpu=${o.model}`}>
              <b>
                <i className={o.available > 0 ? "on" : undefined} />
                {o.name}
              </b>
              <span>{o.memoryGb} GB</span>
              <span className="per-s">${(o.usdPerHour / 3600).toFixed(5)}</span>
              <em>
                <CountUp to={o.usdPerHour} />
              </em>
            </a>
          </li>
        ))}
      </ul>
    </div>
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
  const k = Math.min(1, t / 1.3); // how far through the first part of the step
  const amount = on(0) ? k : 1;
  const found = !on(1) || t > 2;
  const secs = on(2) ? t * 20 : 68;

  return (
    <ol className="lp-how" ref={ref}>
      <li className={on(0) ? "on" : undefined} data-rv style={{ ["--d" as string]: "0s" }}>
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
      <li className={on(1) ? "on" : undefined} data-rv style={{ ["--d" as string]: "0.12s" }}>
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
      <li className={on(2) ? "on" : undefined} data-rv style={{ ["--d" as string]: "0.24s" }}>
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
