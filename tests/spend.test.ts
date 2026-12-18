import { test } from "node:test";
import assert from "node:assert/strict";
import { byGpu, daily, scale, summary, type Rental } from "../lib/spend";

const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).toISOString();
const NOW = new Date(2026, 11, 18, 12, 0).getTime();
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);

test("a rental lands on the day it ran", () => {
  const r: Rental[] = [{ gpu: "T4", spentUsd: 3, startedAt: at(2026, 12, 17, 10), stoppedAt: at(2026, 12, 17, 13) }];
  const d = daily(r, 30, NOW);
  assert.equal(d.length, 30);
  assert.equal(d[29].at.getDate(), 18);
  near(d[28].usd, 3);
  near(d[28].hours, 3);
  near(d.reduce((n, x) => n + x.usd, 0), 3);
});

test("a rental across midnight is split by time", () => {
  const r: Rental[] = [{ gpu: "T4", spentUsd: 4, startedAt: at(2026, 12, 16, 23), stoppedAt: at(2026, 12, 17, 3) }];
  const d = daily(r, 30, NOW);
  near(d[27].usd, 1);
  near(d[28].usd, 3);
  near(d[27].hours + d[28].hours, 4);
});

test("only the part inside the window is counted, and unpaid or unstarted rentals are skipped", () => {
  const r: Rental[] = [
    { gpu: "T4", spentUsd: 10, startedAt: at(2026, 12, 17, 22), stoppedAt: at(2026, 12, 18, 2) },
    { gpu: "T4", spentUsd: 0, startedAt: at(2026, 12, 18, 1), stoppedAt: at(2026, 12, 18, 2) },
    { gpu: "T4", spentUsd: 5, startedAt: null, stoppedAt: null },
  ];
  const d = daily(r, 1, NOW);
  assert.equal(d.length, 1);
  near(d[0].usd, 5);
});

test("a machine still running counts up to now", () => {
  const r: Rental[] = [{ gpu: "H100", spentUsd: 6, startedAt: at(2026, 12, 18, 6), stoppedAt: null }];
  near(daily(r, 7, NOW)[6].hours, 6);
  near(byGpu(r, NOW)[0].hours, 6);
});

test("cards are ranked by spend", () => {
  const r: Rental[] = [
    { gpu: "T4", spentUsd: 1, startedAt: at(2026, 12, 1, 1), stoppedAt: at(2026, 12, 1, 5) },
    { gpu: "H100", spentUsd: 9, startedAt: at(2026, 12, 2, 1), stoppedAt: at(2026, 12, 2, 3) },
    { gpu: "T4", spentUsd: 2, startedAt: at(2026, 12, 3, 1), stoppedAt: at(2026, 12, 3, 2) },
  ];
  const g = byGpu(r, NOW);
  assert.deepEqual(g.map((x) => x.gpu), ["H100", "T4"]);
  near(g[1].usd, 3);
  near(g[1].hours, 5);
});

test("this month, last month, the hourly average and the pace", () => {
  const r: Rental[] = [
    { gpu: "T4", spentUsd: 7, startedAt: at(2026, 12, 10, 1), stoppedAt: at(2026, 12, 10, 8) },
    { gpu: "T4", spentUsd: 3, startedAt: at(2026, 11, 20, 1), stoppedAt: at(2026, 11, 20, 4) },
    { gpu: "T4", spentUsd: 2, startedAt: at(2026, 11, 30, 23), stoppedAt: at(2026, 12, 1, 1) },
  ];
  const s = summary(r, NOW);
  near(s.month, 8);
  near(s.last, 4);
  near(s.hours, 12);
  near(s.perHour, 1);
  near(s.pace!, (8 / 17.5) * 31);
  assert.equal(summary(r, new Date(2026, 11, 1, 6).getTime()).pace, null, "no pace on the first day");
  assert.equal(summary([], NOW).perHour, 0);
});

test("the chart's top is a round number above the tallest bar", () => {
  assert.deepEqual(scale(0), { top: 1, ticks: [0, 0.5, 1] });
  assert.equal(scale(0.07).top, 0.08);
  assert.equal(scale(1.3).top, 1.5);
  assert.equal(scale(2.2).top, 2.5);
  assert.equal(scale(10.5).top, 12);
  assert.equal(scale(48).top, 50);
  assert.equal(scale(100).top, 100);
  assert.deepEqual(scale(7).ticks, [0, 4, 8]);
});
