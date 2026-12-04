// Launch test: rents a real GPU machine with one of the ready setups, using
// the same code the site uses, waits until it answers, then closes it.
//
// Run:  AKASH_MNEMONIC="..." SETUP=jupyter MODEL=rtx3090 npm run akash:launch
// Leave MODEL empty to take the cheapest GPU that's free. It costs a few
// cents and always tries to close the machine, even when a step fails.
import { randomBytes } from "node:crypto";
import { actBalanceUsd, advance, canLaunch, close, deploy, isOpen, type LaunchSpec } from "../lib/akash";
import type { SetupId } from "../lib/catalog";
import { fetchOffers } from "../lib/prices";

const log = (step: string, detail: unknown = "") => console.log(`[${step}]`, detail);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const setup = (process.env.SETUP || "jupyter") as SetupId;
  if (!canLaunch(setup)) throw new Error(`${setup} can't be launched yet.`);
  const offers = (await fetchOffers()).filter((o) => o.available > 0).sort((a, b) => a.usdPerHour - b.usdPerHour);
  // With no model named, take the GPU with the most cards free among the cheaper half.
  const pick = offers.slice(0, Math.ceil(offers.length / 2)).sort((a, b) => b.available - a.available)[0];
  const offer = process.env.MODEL ? offers.find((o) => o.model === process.env.MODEL) : pick;
  const mult = Number(process.env.PRICE_MULT) || 1.1;
  if (!offer) throw new Error("That GPU isn't free right now.");
  log("gpu", `${offer.name}, ${offer.available} free, providers ask about $${offer.akashUsdPerHour.toFixed(3)} an hour`);
  log("credit", `$${(await actBalanceUsd()).toFixed(2)} of ACT in the wallet`);

  const spec: LaunchSpec = { setup, model: offer.model, count: 1, maxUsdPerHour: offer.akashUsdPerHour * mult, secret: randomBytes(12).toString("hex") };
  const began = Date.now();
  let state = await deploy(spec, 5);
  log("order", `placed, dseq ${state.dseq}`);
  try {
    let said = "";
    for (;;) {
      if (Date.now() - began > 12 * 60_000) throw new Error("The machine didn't come up within 12 minutes.");
      if (state.stage === "deployed" && Date.now() - began > 3 * 60_000) throw new Error(`No provider offered this GPU within 3 minutes at up to $${spec.maxUsdPerHour.toFixed(3)} an hour.`);
      await sleep(8000);
      const r = await advance(state);
      state = r.state;
      if (r.ready) {
        log("ready", `after ${Math.round((Date.now() - began) / 1000)}s at ${r.url.split("?")[0]} (provider ${state.provider})`);
        break;
      }
      if (r.waiting !== said) log("waiting", `${Math.round((Date.now() - began) / 1000)}s: ${(said = r.waiting)}`);
    }
    log("result", "PASS");
  } finally {
    try {
      await close(state.dseq);
      log("closed", `dseq ${state.dseq}, still open on Akash: ${await isOpen(state.dseq)}`);
      log("credit", `$${(await actBalanceUsd()).toFixed(2)} of ACT left`);
    } catch (e) {
      log("CLOSE FAILED", `close dseq ${state.dseq} by hand in Akash Console. ${e instanceof Error ? e.message : e}`);
    }
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    log("result", `FAIL: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  },
);
