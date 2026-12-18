// Spending worked out from a wallet's own rentals. Nothing here talks to a server:
// it turns the list the account already has into days, cards and a few totals.

export interface Rental {
  gpu: string;
  spentUsd: number;
  startedAt: string | null;
  stoppedAt: string | null;
}
export interface Day {
  at: Date; // local midnight that starts the day
  usd: number;
  hours: number;
}

const DAY = 86_400_000;
const midnight = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d;
};
const span = (r: Rental, now: number): [number, number] | null => {
  if (!r.startedAt || !(r.spentUsd > 0)) return null;
  const a = new Date(r.startedAt).getTime();
  const b = r.stoppedAt ? new Date(r.stoppedAt).getTime() : now;
  return isFinite(a) && isFinite(b) && b > a ? [a, b] : null;
};

/// The last `days` days, oldest first. A rental that runs past midnight is split
/// between the days it touched, by how long it ran in each.
export function daily(rentals: Rental[], days: number, now = Date.now()): Day[] {
  const first = midnight(now);
  first.setDate(first.getDate() - (days - 1));
  const out: Day[] = Array.from({ length: days }, (_, i) => {
    const at = new Date(first);
    at.setDate(first.getDate() + i);
    return { at, usd: 0, hours: 0 };
  });
  for (const r of rentals) {
    const s = span(r, now);
    if (!s) continue;
    const [a, b] = s;
    for (let i = 0; i < out.length; i++) {
      const from = out[i].at.getTime();
      const to = i + 1 < out.length ? out[i + 1].at.getTime() : from + DAY;
      const part = Math.min(b, to) - Math.max(a, from);
      if (part <= 0) continue;
      out[i].usd += (r.spentUsd * part) / (b - a);
      out[i].hours += part / 3_600_000;
    }
  }
  return out;
}

/// Spend and hours per card, biggest spend first.
export function byGpu(rentals: Rental[], now = Date.now()): { gpu: string; usd: number; hours: number }[] {
  const m = new Map<string, { gpu: string; usd: number; hours: number }>();
  for (const r of rentals) {
    const s = span(r, now);
    if (!s) continue;
    const e = m.get(r.gpu) ?? { gpu: r.gpu, usd: 0, hours: 0 };
    e.usd += r.spentUsd;
    e.hours += (s[1] - s[0]) / 3_600_000;
    m.set(r.gpu, e);
  }
  return [...m.values()].sort((a, b) => b.usd - a.usd);
}

/// The handful of numbers shown above the charts.
export function summary(rentals: Rental[], now = Date.now()) {
  const here = new Date(now);
  const monthStart = new Date(here.getFullYear(), here.getMonth(), 1).getTime();
  const lastStart = new Date(here.getFullYear(), here.getMonth() - 1, 1).getTime();
  const daysInMonth = new Date(here.getFullYear(), here.getMonth() + 1, 0).getDate();
  let month = 0, last = 0, hours = 0, usd = 0;
  for (const r of rentals) {
    const s = span(r, now);
    if (!s) continue;
    const [a, b] = s, len = b - a;
    const within = (from: number, to: number) => Math.max(0, Math.min(b, to) - Math.max(a, from)) / len;
    month += r.spentUsd * within(monthStart, Infinity);
    last += r.spentUsd * within(lastStart, monthStart);
    hours += len / 3_600_000;
    usd += r.spentUsd;
  }
  // How far through the month we are, to the minute, so the first of the month doesn't multiply by thirty.
  const gone = (now - monthStart) / DAY;
  return { month, last, hours, perHour: hours > 0 ? usd / hours : 0, pace: gone >= 1 ? (month / gone) * daysInMonth : null, daysInMonth };
}

/// A round number a little above the tallest bar, and the ticks under it.
export function scale(max: number): { top: number; ticks: number[] } {
  if (!(max > 0)) return { top: 1, ticks: [0, 0.5, 1] };
  const pow = Math.pow(10, Math.floor(Math.log10(max)));
  const top = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((k) => Number((k * pow).toPrecision(3))).find((v) => v >= max) ?? 10 * pow;
  return { top, ticks: [0, top / 2, top] };
}
