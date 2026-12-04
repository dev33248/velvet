"use client";

import { useEffect, useState } from "react";
import { Smile } from "./Smile";

// The first rental ever made on Velvet, replayed on the TV: an RTX 3090 that
// ran for 68 seconds and was charged $0.0038. The numbers are the real ones.
const RATE = 0.2; // dollars an hour
const RAN = 68; // seconds
const SPEED = 4; // the running part plays four times faster than it happened

type Phase = "find" | "load" | "run" | "done";
const clock = (s: number) => `00:${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function TvStage() {
  const [phase, setPhase] = useState<Phase>("run");
  const [secs, setSecs] = useState(RAN);

  useEffect(() => {
    // People who ask for less motion see the finished receipt, standing still.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setPhase("done");
    let t0 = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = (now - t0) / 1000;
      if (t < 2.4) setPhase("find");
      else if (t < 4.6) setPhase("load");
      else if (t < 4.6 + RAN / SPEED) {
        setPhase("run");
        setSecs((t - 4.6) * SPEED);
      } else if (t < 4.6 + RAN / SPEED + 5) {
        setPhase("done");
        setSecs(RAN);
      } else t0 = now;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  const waiting = phase === "find" || phase === "load";
  const shown = waiting ? 0 : secs;
  const label = { find: "Finding a provider", load: "Loading Jupyter", run: "Running", done: "Stopped" }[phase];

  return (
    <figure className="stage">
      <svg className="ears" viewBox="0 0 120 60" aria-hidden="true">
        <path d="M14 6 L60 54 L112 2" fill="none" stroke="#0D0E20" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div className="tv">
        <div className="screen" aria-live="off">
          <div className="scr-top">
            <span className={`dot ${phase}`} />
            <span>{label}</span>
            <Smile />
          </div>
          <div className="scr-gpu">RTX 3090 · Jupyter · $0.20 an hour</div>
          <div className="scr-time">{clock(shown)}</div>
          <div className="scr-cost">${((shown * RATE) / 3600).toFixed(4)}</div>
          <div className="scr-bar">
            <i style={{ width: `${waiting ? 0 : (shown / RAN) * 100}%` }} />
          </div>
          <div className="scr-foot">{phase === "done" ? "68 seconds used. Nothing more charged." : waiting ? "No charge while it starts." : "Charged for each second, nothing else."}</div>
        </div>
        <div className="knobs" aria-hidden="true">
          <b className="k1" />
          <b className="k2" />
          <i />
          <i />
          <i />
          <i />
        </div>
      </div>
      <div className="legs" aria-hidden="true">
        <i />
        <i />
      </div>
      <figcaption>Replay of the first rental on Velvet, 4 December 2026.</figcaption>
    </figure>
  );
}
