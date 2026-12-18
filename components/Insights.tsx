"use client";

import { useMemo } from "react";
import { byGpu, daily, scale, summary, type Rental } from "@/lib/spend";

const money = (n: number) => `$${n >= 100 ? n.toFixed(0) : n >= 1 ? n.toFixed(2) : n.toFixed(n >= 0.01 || n === 0 ? 2 : 4)}`;
const hrs = (h: number) => (h >= 10 ? `${Math.round(h)} hr` : h >= 1 ? `${h.toFixed(1)} hr` : `${Math.max(1, Math.round(h * 60))} min`);
const tick = (n: number) => `$${n >= 10 || n === 0 ? n.toFixed(0) : n >= 1 ? n.toFixed(n % 1 ? 1 : 0) : n.toFixed(2)}`;
const dayName = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });

// Spending as pictures: the last thirty days, and where the money went by card.
// One colour throughout, because every bar measures the same thing.
export function Insights({ rentals, now }: { rentals: Rental[]; now: number }) {
  // Rounded to the minute so the charts don't redraw on every tick of a running meter.
  const at = Math.floor(now / 60_000) * 60_000;
  const days = useMemo(() => daily(rentals, 30, at), [rentals, at]);
  const cards = useMemo(() => byGpu(rentals, at), [rentals, at]);
  const sum = useMemo(() => summary(rentals, at), [rentals, at]);
  const { top, ticks } = scale(Math.max(...days.map((d) => d.usd)));
  const any = days.some((d) => d.usd > 0);
  const most = cards[0]?.usd ?? 0;

  return (
    <div className="ins">
      <ul className="ins-tiles">
        <li>
          <span>Last month</span>
          <b>{money(sum.last)}</b>
        </li>
        <li>
          <span>Time on GPUs</span>
          <b>{hrs(sum.hours)}</b>
        </li>
        <li>
          <span>Average per hour</span>
          <b>{money(sum.perHour)}</b>
        </li>
        <li>
          <span>On pace for this month</span>
          <b>{sum.pace == null ? "Too early" : money(sum.pace)}</b>
        </li>
      </ul>

      <section className="ins-card">
        <h3>Last 30 days</h3>
        {any ? (
          <div className="ins-plot" role="img" aria-label={`Spending per day for the last 30 days. The highest day was ${money(Math.max(...days.map((d) => d.usd)))}.`}>
            <div className="ins-y" aria-hidden="true">
              {[...ticks].reverse().map((t) => (
                <span key={t}>{tick(t)}</span>
              ))}
            </div>
            <div className="ins-cols">
              {days.map((d, i) => (
                <div key={i} className={`ins-col${d.usd > 0 ? "" : " zero"}${i > 22 ? " late" : ""}`} tabIndex={d.usd > 0 ? 0 : -1} aria-label={`${dayName(d.at)}: ${money(d.usd)} over ${hrs(d.hours)}`}>
                  <i style={{ height: `${Math.max(d.usd > 0 ? 1.5 : 0, (d.usd / top) * 100)}%` }} />
                  {d.usd > 0 && (
                    <em style={{ bottom: `calc(${Math.min(78, (d.usd / top) * 100)}% + 8px)` }}>
                      <b>{money(d.usd)}</b>
                      {dayName(d.at)}, {hrs(d.hours)}
                    </em>
                  )}
                  {(i % 7 === 1 || i === 29) && <small>{i === 29 ? "Today" : dayName(d.at)}</small>}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="quiet">Nothing spent in the last 30 days.</p>
        )}
      </section>

      {cards.length > 0 && (
        <section className="ins-card">
          <h3>Where it went</h3>
          <ul className="ins-rows">
            {cards.slice(0, 6).map((c) => (
              <li key={c.gpu} title={`${c.gpu}: ${money(c.usd)} over ${hrs(c.hours)}`}>
                <span>{c.gpu}</span>
                <div>
                  <i style={{ width: `${Math.max(1, (c.usd / most) * 100)}%` }} />
                </div>
                <b>{money(c.usd)}</b>
                <small>{hrs(c.hours)}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
