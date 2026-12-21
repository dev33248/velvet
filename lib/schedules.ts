// Scheduled rentals: "run this order every weekday at 02:00, for 3 hours".
// The sweep (every few minutes) starts each one when its time comes, through
// the same route a person uses, so every check a normal rental gets applies.
import type { Sql } from "./store";

const w = (x: string) => x.toLowerCase();
export const MAX_SCHEDULES = 5;
// GitHub's scheduler can run late, so a run still starts up to this long after its time.
export const LATE_MINUTES = 25;

export type Spec = Record<string, unknown> & { model: string; memoryGb: number; count: number; setup: string };
export type Schedule = {
  id: string; gpu: string; spec: Spec; days: number[]; startMinute: number; tz: string; runMinutes: number;
  paused: boolean; lastRunAt: string | null; lastNote: string | null; nextRunAt: string | null; createdAt: string;
};

// The UTC offset of a time zone at an instant, in milliseconds.
function offsetAt(at: number, tz: string): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(at)).map((x) => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(at / 1000) * 1000;
}
// A wall-clock time in a time zone, as an instant. Correct across daylight saving changes.
export function zoned(y: number, m: number, d: number, minute: number, tz: string): number {
  const guess = Date.UTC(y, m - 1, d, Math.floor(minute / 60), minute % 60);
  const first = guess - offsetAt(guess, tz);
  return guess - offsetAt(first, tz);
}
// The local calendar day of an instant in a time zone.
function localDay(at: number, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" }).formatToParts(new Date(at)).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, dow: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday) };
}
export const validTz = (tz: string) => { try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; } };

// Every run time from `fromDays` days back to `toDays` ahead, in order.
function runs(s: { days: number[]; startMinute: number; tz: string }, now: number, fromDays: number, toDays: number): number[] {
  const out: number[] = [];
  for (let k = -fromDays; k <= toDays; k++) {
    const day = localDay(now + k * 86_400_000, s.tz);
    if (!s.days.includes(day.dow)) continue;
    const at = zoned(day.y, day.m, day.d, s.startMinute, s.tz);
    if (!out.includes(at)) out.push(at);
  }
  return out.sort((a, b) => a - b);
}
// The run that should start now, if any: its time has passed by no more than
// LATE_MINUTES and it hasn't run yet.
export function dueRun(s: { days: number[]; startMinute: number; tz: string; lastRunAt: number | null }, now: number): number | null {
  const hit = runs(s, now, 1, 0).filter((t) => t <= now && now - t <= LATE_MINUTES * 60_000 && (s.lastRunAt == null || s.lastRunAt < t));
  return hit.length ? hit[hit.length - 1] : null;
}
export function nextRun(s: { days: number[]; startMinute: number; tz: string }, now: number): number | null {
  return runs(s, now, 0, 8).find((t) => t > now) ?? null;
}

const row = (x: Record<string, any>, now = Date.now()): Schedule => {
  const s = { days: (x.days as number[]).map(Number), startMinute: Number(x.start_minute), tz: x.tz as string };
  return {
    id: x.id, gpu: x.gpu_name, spec: x.spec, ...s, runMinutes: Number(x.run_minutes), paused: !!x.paused,
    lastRunAt: x.last_run_at ? new Date(x.last_run_at).toISOString() : null, lastNote: x.last_note ?? null,
    nextRunAt: x.paused ? null : (nextRun(s, now) ? new Date(nextRun(s, now)!).toISOString() : null), createdAt: new Date(x.created_at).toISOString(),
  };
};

export async function addSchedule(sql: Sql, wallet: string, v: { gpu: string; spec: Spec; days: number[]; startMinute: number; tz: string; runMinutes: number }): Promise<Schedule> {
  const [x] = await sql(
    `INSERT INTO schedules (wallet, gpu_name, spec, days, start_minute, tz, run_minutes) VALUES ($1, $2, $3::jsonb, $4::int[], $5, $6, $7) RETURNING *`,
    [w(wallet), v.gpu, JSON.stringify(v.spec), v.days, v.startMinute, v.tz, v.runMinutes],
  );
  return row(x);
}
export async function mySchedules(sql: Sql, wallet: string): Promise<Schedule[]> {
  return (await sql(`SELECT * FROM schedules WHERE wallet = $1 ORDER BY created_at`, [w(wallet)])).map((x) => row(x));
}
export async function pauseSchedule(sql: Sql, wallet: string, id: string, paused: boolean): Promise<boolean> {
  return (await sql(`UPDATE schedules SET paused = $3 WHERE id = $1 AND wallet = $2 RETURNING id`, [id, w(wallet), paused])).length > 0;
}
export async function removeSchedule(sql: Sql, wallet: string, id: string): Promise<boolean> {
  return (await sql(`DELETE FROM schedules WHERE id = $1 AND wallet = $2 RETURNING id`, [id, w(wallet)])).length > 0;
}

// Claims a run so two sweeps can never start it twice. True when this caller won.
export async function claimRun(sql: Sql, id: string, at: number): Promise<boolean> {
  return (await sql(`UPDATE schedules SET last_run_at = $2 WHERE id = $1 AND NOT paused AND (last_run_at IS NULL OR last_run_at < $2) RETURNING id`, [id, new Date(at).toISOString()])).length > 0;
}
export async function noteRun(sql: Sql, id: string, note: string) {
  await sql(`UPDATE schedules SET last_note = $2 WHERE id = $1`, [id, note.slice(0, 300)]);
}
export async function activeSchedules(sql: Sql): Promise<(Schedule & { wallet: string })[]> {
  return (await sql(`SELECT * FROM schedules WHERE NOT paused`)).map((x) => ({ ...row(x), wallet: x.wallet as string }));
}

// "Weekdays at 02:00 for 3 hours"
export function describe(s: { days: number[]; startMinute: number; runMinutes: number }): string {
  const d = [...s.days].sort();
  const names = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
  const when = d.length === 7 ? "Every day" : d.join() === "1,2,3,4,5" ? "Weekdays" : d.join() === "0,6" ? "Weekends" : d.map((x) => names[x]).join(", ").replace(/, ([^,]*)$/, " and $1");
  const hh = String(Math.floor(s.startMinute / 60)).padStart(2, "0"), mm = String(s.startMinute % 60).padStart(2, "0");
  const len = s.runMinutes >= 60 ? `${Math.round(s.runMinutes / 6) / 10} hour${s.runMinutes === 60 ? "" : "s"}` : `${s.runMinutes} minutes`;
  return `${when} at ${hh}:${mm} for ${len}`;
}
