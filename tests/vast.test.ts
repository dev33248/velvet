import assert from "node:assert/strict";
import { test } from "node:test";
import { withVast, type GpuOffer } from "../lib/prices";
import { vastAddress, vastPick, vastRun, type VastOffer } from "../lib/vast";

const akash: GpuOffer[] = [{ model: "rtx3090", name: "RTX 3090", memoryGb: 24, available: 2, akashUsdPerHour: 0.2, usdPerHour: 0.25 }];
const v = (id: number, model: string, usd: number, count = 1, memoryGb = 24): VastOffer => ({ id, model, count, memoryGb, usdPerHour: usd, country: "US" });

test("Vast adds stock, lowers the price when cheaper, and brings cards Akash lacks", () => {
  const out = withVast(akash, [v(1, "rtx3090", 0.16), v(2, "rtx3090", 0.18), v(3, "rtx4090", 0.3), v(4, "rtx3090", 0.1, 2)], 1.25);
  const r3090 = out.find((o) => o.model === "rtx3090")!;
  assert.equal(r3090.available, 4, "two Akash cards plus two single-card Vast machines; the 2-card machine isn't counted");
  assert.equal(r3090.usdPerHour, 0.2, "ceil(0.16 x 1.25)");
  assert.equal(r3090.akashUsdPerHour, 0.2);
  const r4090 = out.find((o) => o.model === "rtx4090")!;
  assert.equal(r4090.akashUsdPerHour, 0, "Vast only");
  assert.equal(r4090.usdPerHour, 0.38);
});

test("vastPick takes the cheapest exact machine under the price", () => {
  const offers = [v(1, "rtx3090", 0.16), v(2, "rtx3090", 0.4, 2), v(3, "rtx3090", 0.18)];
  assert.equal(vastPick(offers, "rtx3090", 1, 0.2)?.id, 1);
  assert.equal(vastPick(offers, "rtx3090", 1, 0.15), null);
  assert.equal(vastPick(offers, "rtx3090", 2, 0.5)?.id, 2);
});

test("a Jupyter machine on Vast maps its port and signs in with the token", () => {
  const spec = { setup: "jupyter" as const, model: "rtx3090", count: 1, maxUsdPerHour: 1, secret: "s3cret" };
  const run = vastRun(spec);
  assert.equal(run.env["-p 8888:8888"], "1");
  assert.ok(run.args.includes("--IdentityProvider.token=s3cret"));
  const a = vastAddress({ actual_status: "running", public_ipaddr: "1.2.3.4", ports: { "8888/tcp": [{ HostPort: "40123" }] } }, spec)!;
  assert.equal(a.url, "http://1.2.3.4:40123/lab?token=s3cret");
  assert.equal(vastAddress({ actual_status: "running", public_ipaddr: "1.2.3.4", ports: {} }, spec), null);
});

test("desktop and image generation run on Vast with their own ports", () => {
  const base = { model: "rtx4090", count: 1, maxUsdPerHour: 1, secret: "pw" };
  const d = vastRun({ ...base, setup: "desktop" as const });
  assert.equal(d.port, 3000);
  assert.equal(d.env.PASSWORD, "pw");
  assert.equal(d.env["-p 3000:3000"], "1");
  const g = vastRun({ ...base, setup: "image-gen" as const });
  assert.equal(g.port, 8188);
  assert.deepEqual(g.args, ["bash", "/runner-scripts/entrypoint.sh"]);
  const a = vastAddress({ actual_status: "running", public_ipaddr: "5.6.7.8", ports: { "3000/tcp": [{ HostPort: "41000" }] } }, { ...base, setup: "desktop" as const })!;
  assert.equal(a.url, "http://5.6.7.8:41000");
  assert.match(a.access, /velvet/);
});
