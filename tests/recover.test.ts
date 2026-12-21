import assert from "node:assert/strict";
import { test } from "node:test";
import { recoveryOrder } from "../lib/recover";

const now = Date.parse("2026-12-21T12:00:00Z");
const spec = { model: "rtx3090", memoryGb: 24, count: 1, setup: "jupyter", capMinutes: 120, workspace: "main" };

test("a replacement gets only what was left of a time limit, and keeps the workspace", () => {
  const o = recoveryOrder({ order_spec: spec, cap_seconds: 7200, started_at: new Date(now - 45 * 60_000) }, now)!;
  assert.equal(o.capMinutes, 75);
  assert.equal(o.workspace, "main");
  assert.equal(o.autoRecover, true);
  assert.equal(recoveryOrder({ order_spec: spec, cap_seconds: 7200, started_at: new Date(now - 117 * 60_000) }, now), null, "under 5 minutes left isn't worth it");
});

test("a dollar limit carries over minus what was spent, and no limit stays no limit", () => {
  const o = recoveryOrder({ order_spec: { ...spec, capMinutes: null, capUsd: 5 }, cap_seconds: null, started_at: new Date(now - 3600_000), spent_usd: 1.2 }, now)!;
  assert.equal(o.capUsd, 3.8);
  assert.equal(recoveryOrder({ order_spec: { ...spec, capMinutes: null, capUsd: 5 }, cap_seconds: null, started_at: null, spent_usd: 4.9 }, now), null);
  const free = recoveryOrder({ order_spec: { ...spec, capMinutes: null }, cap_seconds: null, started_at: null }, now)!;
  assert.equal(free.capMinutes, null);
});
