import assert from "node:assert/strict";
import { test } from "node:test";
import { blockedReason } from "../lib/guard";
import { toOffers } from "../lib/prices";
import { parseHours, parseJob, recommend } from "../lib/sizing";

// A cut of the real Akash price list (3 Dec 2026).
const akash = [
  { model: "a100", ram: "80Gi", availability: { total: 120, available: 26 }, price: { weightedAverage: 1.67 } },
  { model: "h100", ram: "80Gi", availability: { total: 64, available: 4 }, price: { weightedAverage: 2.78 } },
  { model: "rtx3090", ram: "24Gi", availability: { total: 10, available: 6 }, price: { weightedAverage: 0.16 } },
  { model: "rtx4090", ram: "24Gi", availability: { total: 2, available: 2 }, price: { weightedAverage: 0.34 } },
  { model: "t4", ram: "16Gi", availability: { total: 2, available: 2 }, price: { weightedAverage: 0.15 } },
  { model: "b300", ram: "288Gi", availability: { total: 16, available: 0 }, price: null },
  { model: "gtx1050", ram: "2Gi", availability: { total: 1, available: 1 }, price: { weightedAverage: 0 } },
  { model: "rtx5090", ram: "32Gi", availability: { total: 6, available: 6 }, price: { weightedAverage: 0.2 } },
  { model: "rtx5090", ram: "32Gi", availability: { total: 40, available: 24 }, price: { weightedAverage: 0.21 } },
  { model: "v100", ram: "32Gi", availability: { total: 40, available: 24 }, price: { weightedAverage: 0.1 } },
];
const offers = toOffers(akash, 1.25);

test("offers drop unpriced, unknown and sold-out cards and apply the markup", () => {
  assert.equal(offers.some((o) => o.model === "b300" || o.model === "gtx1050" || o.model === "v100"), false);
  const a100 = offers.find((o) => o.model === "a100")!;
  assert.equal(a100.usdPerHour, 2.09); // 1.67 * 1.25 = 2.0875, rounded up
  const dup = offers.find((o) => o.model === "rtx5090")!;
  assert.equal(dup.available, 30);
  assert.equal(dup.usdPerHour, 0.25);
});

test("hours are read from plain English", () => {
  assert.equal(parseHours("for 3 hours"), 3);
  assert.equal(parseHours("2 days please"), 48);
  assert.equal(parseHours("run it tonight"), 8);
  assert.equal(parseHours("no time given"), 2);
});

test("a 70B chat model gets one big card", () => {
  const r = recommend(parseJob("Run a 70B chat model for 3 hours"), offers)!;
  assert.equal(r.setup.id, "chat-model");
  assert.equal(r.gpu.model, "a100");
  assert.equal(r.count, 1);
  assert.equal(r.hours, 3);
  assert.equal(r.totalUsd, 6.27);
});

test("small jobs get the cheapest card that fits, with no minimum by default", () => {
  const payg = recommend(parseJob("a jupyter notebook for an hour"), offers)!;
  assert.equal(payg.hours, 1);
  assert.equal(payg.totalUsd, 0.19);
  const r = recommend(parseJob("a jupyter notebook for an hour"), offers, 5)!;
  assert.equal(r.gpu.model, "t4");
  assert.ok(r.totalUsd >= 5);
  assert.ok(r.notes.some((n) => n.includes("smallest order")));
});

test("a named card is respected", () => {
  const r = recommend(parseJob("I want an H100 for 2 hours"), offers)!;
  assert.equal(r.gpu.model, "h100");
});

test("a job too big for one card uses several", () => {
  const r = recommend(parseJob("fine-tune a 120B model for 4 hours"), offers)!;
  assert.ok(r.count > 1);
  assert.ok(r.gpu.memoryGb * r.count >= 188);
});

test("mining and attacks are refused, ordinary wording is not", () => {
  assert.ok(blockedReason("I want to mine monero"));
  assert.ok(blockedReason("run hashcat"));
  assert.equal(blockedReason("train a model on data of mine"), null);
  assert.equal(blockedReason("a data mining notebook"), null);
});
