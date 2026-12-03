import assert from "node:assert/strict";
import { test } from "node:test";
import { gpuHours, monthlyVram, monthlyYieldUsd } from "../lib/vram";

test("a $5,000 deposit at 7% a year earns about $29 a month", () => {
  assert.equal(Math.round(monthlyYieldUsd(5000, 7) * 100) / 100, 29.17);
});

test("yield kept as vRAM is worth 1.2x", () => {
  assert.equal(Math.round(monthlyVram(5000, 7) * 100) / 100, 35);
});

test("vRAM converts to whole GPU hours at the card's price", () => {
  assert.equal(gpuHours(35, 0.2), 175);
  assert.equal(gpuHours(35, 2.07), 16);
  assert.equal(gpuHours(35, 0), 0);
});

test("negative inputs never produce negative credits", () => {
  assert.equal(monthlyVram(-100, 7), 0);
  assert.equal(monthlyVram(100, -7), 0);
});
