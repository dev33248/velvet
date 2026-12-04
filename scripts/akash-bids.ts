// Price check: asks Akash providers what they'd charge for each GPU, without
// renting anything. Places an order with a high ceiling, reads the offers,
// then cancels. Costs only network fees.
//
// Run:  AKASH_MNEMONIC="..." MODELS=a100,rtx4090 npm run akash:bids
import { client, close, deploy, type LaunchSpec } from "../lib/akash";
import { fetchOffers } from "../lib/prices";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const BLOCKS_PER_HOUR = 590;

async function main() {
  const { sdk, owner } = await client();
  const offers = await fetchOffers();
  const models = (process.env.MODELS || "a100").split(",").map((m) => m.trim());
  for (const entry of models) {
    // "a100:40" checks the 40 GB size of a card that comes in more than one.
    const [model, ram] = entry.split(":");
    const offer = offers.find((o) => o.model === model && (!ram || o.memoryGb === Number(ram)));
    if (!offer) {
      console.log(`[${model}] not on the price list right now`);
      continue;
    }
    const spec: LaunchSpec = { setup: "jupyter", model, count: 1, ramGi: ram ? Number(ram) : undefined, maxUsdPerHour: offer.akashUsdPerHour * 3, secret: "x" };
    const state = await deploy(spec, 5);
    try {
      let prices: number[] = [];
      for (let i = 0; i < 9; i++) {
        await sleep(10000);
        const { bids } = await sdk.akash.market.v1beta5.getBids({ filters: { owner, dseq: BigInt(state.dseq), gseq: 0, oseq: 0, provider: "", state: "open", bseq: 0 } });
        prices = bids.map((b) => (Number(b.bid?.price?.amount ?? 0) * BLOCKS_PER_HOUR) / 1_000_000).sort((a, b) => a - b);
        if (prices.length && i >= 3) break;
      }
      console.log(
        `[${entry}] list price $${offer.akashUsdPerHour.toFixed(3)}/hr, ${offer.available} shown free, Velvet charges $${offer.usdPerHour.toFixed(3)}/hr. ` +
          (prices.length ? `${prices.length} offers: ${prices.map((p) => `$${p.toFixed(3)}`).join(", ")}` : "no offers in 90 seconds"),
      );
    } finally {
      await close(state.dseq).catch((e) => console.log(`[${model}] CLOSE FAILED for dseq ${state.dseq}: ${e instanceof Error ? e.message : e}`));
    }
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    console.log(`[result] FAIL: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  },
);
