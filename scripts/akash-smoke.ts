// Akash smoke test: rent the smallest possible machine (a web server, no GPU),
// check it comes up, then close it. This proves the wallet, the deposit, the
// bidding and the provider handshake all work before real orders depend on them.
//
// Run:  AKASH_MNEMONIC="..." npm run akash:smoke
// It never prints the mnemonic. It costs a few cents and always tries to close
// the machine, even when a step fails.
import https from "node:https";
import {
  ACT_DENOM,
  JwtTokenManager,
  createChainNodeSDK,
  createStargateClient,
  generateManifest,
  generateManifestVersion,
  manifestToSortedJSON,
  yaml,
  type SDLInput,
} from "@akashnetwork/chain-sdk";
import { Secp256k1HdWallet } from "@cosmjs/amino";

// Public endpoints from github.com/akash-network/net (mainnet/meta.json).
// The test tries each in turn and uses the first one that answers.
const list = (v: string | undefined, d: string[]) => (v ? v.split(",").map((x) => x.trim()) : d);
const RPCS = list(process.env.AKASH_RPC, [
  "https://rpc.akt.dev/rpc",
  "https://rpc.akashnet.net:443",
  "https://akash-rpc.publicnode.com:443",
  "https://akash-rpc.polkachu.com:443",
]);
const GRPCS = list(process.env.AKASH_GRPC, ["https://akash-grpc.publicnode.com:443", "https://akash.lavenderfive.com:443"]);
const DENOM = process.env.AKASH_DENOM || ACT_DENOM;
const DEPOSIT = process.env.AKASH_DEPOSIT || "5000000"; // 5 units
const mnemonic = process.env.AKASH_MNEMONIC;

const log = (step: string, detail: unknown = "") => console.log(`[${step}]`, detail);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Providers use self-signed certificates. For this test we accept them; the
// production launch code must check the certificate against the one the
// provider published on chain before this is used for customers.
function providerRequest(method: string, url: string, token: string, body?: string): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      { method, rejectUnauthorized: false, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(body ? { "Content-Length": Buffer.byteLength(body) } : {}) }, timeout: 30000 },
      (res) => {
        let text = "";
        res.on("data", (c) => (text += c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, text }));
      },
    );
    req.on("timeout", () => req.destroy(new Error("provider timed out")));
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

async function main() {
  if (!mnemonic) throw new Error("Set AKASH_MNEMONIC first.");
  const wallet = await Secp256k1HdWallet.fromMnemonic(mnemonic, { prefix: "akash" });
  const [{ address: owner }] = await wallet.getAccounts();
  log("wallet", owner);

  let RPC = "";
  for (const u of RPCS) {
    try {
      const r = await fetch(`${u.replace(/\/$/, "")}/status`, { signal: AbortSignal.timeout(8000) });
      const chain = (await r.json())?.result?.node_info?.network;
      if (chain) {
        RPC = u;
        log("rpc", `${u} (${chain})`);
        break;
      }
    } catch (e) {
      log("rpc skipped", `${u}: ${e instanceof Error ? e.message : e}`);
    }
  }
  if (!RPC) throw new Error("None of the Akash RPC endpoints answered.");

  let sdk: ReturnType<typeof createChainNodeSDK> | undefined;
  let balances: { denom: string; amount: string }[] = [];
  for (const u of GRPCS) {
    try {
      const s = createChainNodeSDK({
        query: { baseUrl: u },
        tx: { signer: createStargateClient({ baseUrl: RPC, signerMnemonic: mnemonic }) },
      });
      balances = (await s.cosmos.bank.v1beta1.getAllBalances({ address: owner })).balances;
      sdk = s;
      log("grpc", u);
      break;
    } catch (e) {
      log("grpc skipped", `${u}: ${e instanceof Error ? e.message : e}`);
    }
  }
  if (!sdk) throw new Error("None of the Akash gRPC endpoints answered.");
  log("balances", balances.map((b) => `${b.amount} ${b.denom}`).join(", ") || "empty");
  const bal = async (denom: string) =>
    BigInt((await sdk.cosmos.bank.v1beta1.getAllBalances({ address: owner })).balances.find((x) => x.denom === denom)?.amount ?? "0");
  let have = BigInt(balances.find((b) => b.denom === DENOM)?.amount ?? "0");

  // Deployments are paid in ACT, which is made by burning AKT. If the wallet
  // only holds AKT, convert it here and keep 0.25 AKT back for network fees.
  // The conversion is queued and settles a little later, so a second run
  // waits for a queued one instead of burning again.
  const show = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x));
  const records = async () =>
    (await sdk.akash.bme.v1.getLedgerRecords({ filters: { source: owner }, pagination: { limit: 5, reverse: true } })).records;
  if (have < BigInt(DEPOSIT) && DENOM === ACT_DENOM) {
    log("act status", show(await sdk.akash.bme.v1.getStatus().catch((e: unknown) => String(e))));
    log("act params", show(await sdk.akash.bme.v1.getParams().catch((e: unknown) => String(e))));
    log("act records", show(await records().catch((e: unknown) => String(e))));
    const akt = BigInt(balances.find((b) => b.denom === "uakt")?.amount ?? "0");
    const burn = akt - BigInt(process.env.AKASH_FEE_RESERVE || "250000");
    if (burn >= 1000000n) {
      log("convert", `burning ${burn} uakt to make ACT`);
      const res = await sdk.akash.bme.v1.mintACT({ owner, to: owner, coinsToBurn: { denom: "uakt", amount: burn.toString() } });
      log("convert reply", show(res));
    } else {
      log("convert", `only ${akt} uakt left, waiting for an earlier conversion to settle`);
    }
    for (let i = 0; i < 24 && have < BigInt(DEPOSIT); i++) {
      await sleep(30000);
      have = await bal(DENOM);
      if (i % 4 === 3) log("waiting", `${have} ${DENOM}, ${await bal("uakt")} uakt`);
      // Akash refuses conversions under its minimum (10 ACT, about $10) and hands the AKT back.
      const last = (await records().catch(() => []))[0];
      if (have < BigInt(DEPOSIT) && last?.canceledRecord) {
        throw new Error(
          last.canceledRecord.cancelReason === 6
            ? "Akash turned the conversion down because it's under the 10 ACT minimum, about $10 of AKT. The AKT is back in the wallet. Add more AKT and run again."
            : `Akash cancelled the conversion (reason ${last.canceledRecord.cancelReason}). The AKT is back in the wallet.`,
        );
      }
    }
    log("converted", `${have} ${DENOM}`);
    if (have < BigInt(DEPOSIT)) log("act records", show(await records().catch((e: unknown) => String(e))));
  }
  if (have < BigInt(DEPOSIT)) throw new Error(`Need at least ${DEPOSIT} ${DENOM} for the deposit, wallet has ${have}. Add more AKT and run again.`);

  const pricing = { web: { denom: DENOM, amount: 10000 } };
  const sdl: SDLInput = yaml`
version: "2.0"
services:
  web:
    image: nginx:1.27-alpine
    expose:
      - port: 80
        as: 80
        to:
          - global: true
profiles:
  compute:
    web:
      resources:
        cpu:
          units: 0.5
        memory:
          size: 512Mi
        storage:
          size: 1Gi
  placement:
    dcloud:
      pricing: ${pricing}
deployment:
  web:
    dcloud:
      profile: web
      count: 1
`;
  const built = generateManifest(sdl);
  if (!built.ok) throw new Error(`SDL rejected: ${JSON.stringify(built.value)}`);
  const { groups, groupSpecs } = built.value;
  const hash = await generateManifestVersion(groups);

  const latest = await sdk.cosmos.base.tendermint.v1beta1.getLatestBlock({});
  const dseq = latest.block!.header!.height;
  const id = { owner, dseq };

  let created = false;
  try {
    await sdk.akash.deployment.v1beta4.createDeployment({
      id,
      groups: groupSpecs,
      hash,
      deposit: { amount: { denom: DENOM, amount: DEPOSIT }, sources: [1] },
      reclamation: undefined,
    });
    created = true;
    log("deployment", `created, dseq ${dseq}`);

    let bids: Awaited<ReturnType<typeof sdk.akash.market.v1beta5.getBids>>["bids"] = [];
    for (let i = 0; i < 12 && !bids.length; i++) {
      await sleep(8000);
      bids = (await sdk.akash.market.v1beta5.getBids({ filters: { owner, dseq, gseq: 0, oseq: 0, provider: "", state: "open", bseq: 0 } })).bids;
    }
    if (!bids.length) throw new Error("No provider bid within 96 seconds.");
    const best = bids
      .map((b) => b.bid!)
      .sort((a, b) => Number(a.price?.amount ?? 0) - Number(b.price?.amount ?? 0))[0];
    const bidId = best.id!;
    log("bids", `${bids.length} received, taking ${bidId.provider} at ${best.price?.amount} ${best.price?.denom} per block`);

    await sdk.akash.market.v1beta5.createLease({ bidId });
    log("lease", "created");

    const { provider } = await sdk.akash.provider.v1beta4.getProvider({ owner: bidId.provider });
    const host = provider!.hostUri.replace(/\/$/, "");
    log("provider", host);

    const now = Math.floor(Date.now() / 1000);
    const token = await new JwtTokenManager(wallet).generateToken({ iss: owner, iat: now, nbf: now, exp: now + 900, version: "v1", leases: { access: "full" } });

    const put = await providerRequest("PUT", `${host}/deployment/${dseq}/manifest`, token, manifestToSortedJSON(groups));
    log("manifest", `${put.status} ${put.text.slice(0, 200)}`);
    if (put.status >= 300) throw new Error("Provider refused the manifest.");

    let ready = false;
    for (let i = 0; i < 15 && !ready; i++) {
      await sleep(6000);
      const st = await providerRequest("GET", `${host}/lease/${dseq}/${bidId.gseq}/${bidId.oseq}/status`, token);
      if (st.status === 200) {
        const s = JSON.parse(st.text);
        const web = s?.services?.web;
        ready = !!web && web.available >= 1;
        if (ready) log("ready", `after ${(i + 1) * 6}s at ${(web.uris ?? []).join(", ")}`);
      }
    }
    if (!ready) throw new Error("Machine did not come up within 90 seconds.");
    log("result", "PASS");
  } finally {
    if (created) {
      try {
        await sdk.akash.deployment.v1beta4.closeDeployment({ id });
        log("closed", `dseq ${dseq}, unused deposit returned`);
      } catch (e) {
        log("CLOSE FAILED", `close dseq ${dseq} by hand in Akash Console. ${e instanceof Error ? e.message : e}`);
      }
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
