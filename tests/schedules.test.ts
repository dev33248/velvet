import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { migrate, type Sql } from "../lib/store";
import { addSchedule, claimRun, describe, dueRun, mySchedules, nextRun, pauseSchedule, zoned } from "../lib/schedules";
import { addWait, myWaits, runWaitlist } from "../lib/waitlist";
import type { GpuOffer } from "../lib/prices";

async function fresh(): Promise<Sql> {
  const db = new PGlite();
  const sql: Sql = async (text, params = []) => (await db.query(text, params as unknown[])).rows as Record<string, unknown>[];
  await migrate(sql);
  return sql;
}
const A = "0xabc0000000000000000000000000000000000001";
const weekdays2am = (tz: string) => ({ days: [1, 2, 3, 4, 5], startMinute: 120, tz });

test("a local start time becomes the right instant, across time zones and daylight saving", () => {
  assert.equal(new Date(zoned(2026, 12, 22, 120, "Africa/Lagos")).toISOString(), "2026-12-22T01:00:00.000Z");
  assert.equal(new Date(zoned(2026, 12, 22, 120, "America/New_York")).toISOString(), "2026-12-22T07:00:00.000Z");
  assert.equal(new Date(zoned(2026, 7, 22, 120, "America/New_York")).toISOString(), "2026-07-22T06:00:00.000Z");
});

test("a run is due from its time until 25 minutes later, once, and only on its days", () => {
  const s = weekdays2am("Africa/Lagos");
  const tue = Date.parse("2026-12-22T01:00:00Z"); // Tuesday 02:00 in Lagos
  assert.equal(dueRun({ ...s, lastRunAt: null }, tue - 60_000), null, "not before its time");
  assert.equal(dueRun({ ...s, lastRunAt: null }, tue + 10 * 60_000), tue, "a late sweep still starts it");
  assert.equal(dueRun({ ...s, lastRunAt: tue }, tue + 10 * 60_000), null, "never twice");
  assert.equal(dueRun({ ...s, lastRunAt: null }, tue + 40 * 60_000), null, "too late, skipped");
  const sat = Date.parse("2026-12-26T01:05:00Z");
  assert.equal(dueRun({ ...s, lastRunAt: null }, sat), null, "not on a weekend");
  assert.equal(new Date(nextRun(s, sat)!).toISOString(), "2026-12-28T01:00:00.000Z", "next is Monday");
});

test("a run can be claimed once, and a paused schedule can't be claimed", async () => {
  const sql = await fresh();
  const s = await addSchedule(sql, A, { gpu: "RTX 3090", spec: { model: "rtx3090", memoryGb: 24, count: 1, setup: "jupyter" }, ...weekdays2am("UTC"), runMinutes: 180 });
  const at = Date.parse("2026-12-22T02:00:00Z");
  assert.equal(await claimRun(sql, s.id, at), true);
  assert.equal(await claimRun(sql, s.id, at), false, "a second sweep can't start it again");
  await pauseSchedule(sql, A, s.id, true);
  assert.equal(await claimRun(sql, s.id, at + 86_400_000), false);
  const [mine] = await mySchedules(sql, A);
  assert.equal(mine.paused, true);
  assert.equal(mine.nextRunAt, null);
  assert.equal(describe(mine), "Weekdays at 02:00 for 3 hours");
});

test("a waitlist tells each wallet once when enough cards are free", async () => {
  const sql = await fresh();
  const offer = (available: number): GpuOffer => ({ model: "h100", name: "H100", memoryGb: 80, available, akashUsdPerHour: 2, usdPerHour: 2.5 });
  await addWait(sql, A, { model: "h100", memoryGb: 80, count: 2, gpu: "H100" });
  assert.equal(await runWaitlist(sql, []), 0, "still sold out");
  assert.equal(await runWaitlist(sql, [offer(1)]), 0, "one free isn't enough for two");
  assert.equal(await runWaitlist(sql, [offer(3)]), 1);
  assert.equal(await runWaitlist(sql, [offer(3)]), 0, "told once");
  const [w] = await myWaits(sql, A);
  assert.ok(w.freeAt);
});
