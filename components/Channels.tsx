"use client";

import { useEffect, useState } from "react";

// What Velvet does today, and what is next, shown one at a time like flicking TV channels.
const BEATS: [string, string][] = [
  ["GPUs by", "the second."],
  ["No minimum.", "No account."],
  ["Stop any", "second."],
  ["Next: paid", "by your yield."],
];
const FULL = "GPUs by the second. No minimum, no account. Stop any second. Next: paid by your yield.";

export function Channels() {
  const [i, setI] = useState(0);
  const [still, setStill] = useState(false);

  useEffect(() => {
    // People who ask for less motion get all four at once, standing still.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setStill(true);
    const t = setInterval(() => setI((n) => (n + 1) % BEATS.length), 3200);
    return () => clearInterval(t);
  }, []);

  if (still) {
    return (
      <h1 className="all" aria-label={FULL}>
        {BEATS.map(([a, b]) => (
          <span key={a} aria-hidden="true">
            {a} {b}
          </span>
        ))}
      </h1>
    );
  }

  const [a, b] = BEATS[i];
  return (
    <h1 aria-label={FULL}>
      <span key={`a${i}`} className="tune" aria-hidden="true">
        {a}
      </span>
      <span key={`b${i}`} className="tune" aria-hidden="true">
        {b}
      </span>
    </h1>
  );
}
