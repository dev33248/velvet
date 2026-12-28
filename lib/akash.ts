// Renting and closing real machines on Akash. Server only.
//
// A launch is split into short steps so no single request has to wait for
// the whole thing: deploy() places the order, advance() takes the best offer
// and hands the provider the setup, then keeps checking until the machine
// answers. close() ends the rental and returns the unused deposit.
import { unseal } from "./secrets";
import https from "node:https";
import net from "node:net";
import {
  ACT_DENOM,
  JwtTokenManager,
  createChainNodeSDK,
  createStargateClient,
  generateManifest,
  generateManifestVersion,
  manifestToSortedJSON,
  type SDLInput,
} from "@akashnetwork/chain-sdk";
import { Secp256k1HdWallet } from "@cosmjs/amino";
import WebSocket from "ws";
import type { SetupId } from "./catalog";
import { countryName, providerPlaces, regionOf, REGIONS, type RegionId } from "./places";

// Public endpoints from github.com/akash-network/net (mainnet/meta.json).
const list = (v: string | undefined, d: string[]) => (v ? v.split(",").map((x) => x.trim()) : d);
const RPCS = () =>
  list(process.env.AKASH_RPC, ["https://rpc.akt.dev/rpc", "https://rpc.akashnet.net:443", "https://akash-rpc.publicnode.com:443", "https://akash-rpc.polkachu.com:443"]);
const GRPCS = () => list(process.env.AKASH_GRPC, ["https://akash-grpc.publicnode.com:443", "https://akash.lavenderfive.com:443"]);

const BLOCKS_PER_HOUR = 590; // Akash makes a block about every 6.1 seconds
const MIN_DEPOSIT = 5_000_000; // Akash's minimum, 5 ACT
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// What each ready setup runs. Only setups listed here can be launched.
interface Image {
  image: string;
  port: number;
  env?: (secret: string) => string[];
  path?: (secret: string) => string; // added to the address the customer opens
  access: (secret: string) => string; // one plain line on how to get in
}
export const IMAGES: Partial<Record<SetupId, Image>> = {
  jupyter: {
    image: "quay.io/jupyter/pytorch-notebook:cuda12-latest",
    port: 8888,
    env: (s) => [`JUPYTER_TOKEN=${s}`],
    path: (s) => `/lab?token=${s}`,
    access: () => "The link signs you in. Don't share it.",
  },
  desktop: {
    image: "lscr.io/linuxserver/webtop:ubuntu-xfce",
    port: 3000,
    env: (s) => ["CUSTOM_USER=velvet", `PASSWORD=${s}`],
    access: (s) => `Sign in as velvet with the password ${s}`,
  },
};
IMAGES.chat = {
  image: "ghcr.io/open-webui/open-webui:ollama",
  port: 8080,
  access: () => "Make an account on the first screen. The first account made owns this machine.",
};
IMAGES["image-gen"] = {
  image: "yanwk/comfyui-boot:cu128-slim",
  port: 8188,
  access: () => "Anyone with the link can use it, so don't share it. ComfyUI downloads itself on first start, which takes a few minutes.",
};
// A plain Ubuntu machine with the customer's key on it. The key travels as a
// value, never as part of the script, so it can't change what runs.
const SSH_IMAGE = "nvidia/cuda:12.4.1-runtime-ubuntu22.04";
const SSH_SCRIPT =
  'export DEBIAN_FRONTEND=noninteractive; apt-get update -qq && apt-get install -y -qq openssh-server > /dev/null && mkdir -p /run/sshd /root/.ssh && chmod 700 /root/.ssh && printf "%s\\n" "$SSH_KEY" > /root/.ssh/authorized_keys && chmod 600 /root/.ssh/authorized_keys && exec /usr/sbin/sshd -D -o PasswordAuthentication=no -o PermitRootLogin=prohibit-password';
// A Hugging Face model as a chat page: Open WebUI with Ollama, which pulls the
// model once Ollama is up. The model name travels as a value, never as part of
// the script. start.sh is the image's own start command. The pull retries
// (up to 30 times, 10 s apart) because a big download can be interrupted, and
// Ollama resumes from what it already has.
const CHAT_IMAGE = "ghcr.io/open-webui/open-webui:ollama";
const CHAT_SCRIPT =
  'cd /app/backend && (for i in $(seq 1 90); do ollama list > /dev/null 2>&1 && break; sleep 2; done; n=0; until ollama pull "$HF_MODEL" || [ $n -ge 30 ]; do n=$((n+1)); sleep 10; done) & exec bash start.sh';
// The same model as an OpenAI-style API, served by vLLM.
const API_IMAGE = "vllm/vllm-openai:latest";
export const canLaunch = (setup: string): boolean => setup in IMAGES || setup === "custom" || setup === "ubuntu-ssh" || setup === "model";

export interface LaunchSpec {
  setup: SetupId;
  model: string; // Akash GPU model id, "" for a machine with no GPU (tests only)
  count: number;
  ramGi?: number; // GPU memory per card, set when the model comes in more than one size
  maxUsdPerHour: number; // the most we will pay providers for the whole machine
  secret: string;
  custom?: { image: string; port: number }; // the customer's own image
  sshKey?: string; // the customer's public key, for the SSH setup
  region?: RegionId; // only take an offer from a provider in this region
  hf?: { repo: string; tag: string | null; mode: "chat" | "api"; sizeGb?: number }; // for the Hugging Face setup
  envSealed?: string; // the customer's secrets, still encrypted; opened only when the manifest is built
}
export interface AkashState {
  spec: LaunchSpec;
  dseq: string;
  stage: "deployed" | "leased" | "vast"; // "vast": a machine rented from Vast.ai, not Akash
  supplier?: "vast";
  vastId?: number;
  provider?: string;
  host?: string;
  gseq?: number;
  oseq?: number;
  at: number; // when the order was placed, ms
  costUsdPerHour?: number; // what the provider charges us
  country?: string; // where the provider is, as a two-letter code, when known
  bidsSeen?: number; // offers received so far, for diagnosing a start that got none we could take
  cheapestUsd?: number; // the cheapest offer received, USD an hour for the whole machine
}

// The order lets providers bid up to this much over what we'll actually pay, so
// we can see what they're asking. We still only accept offers within maxUsdPerHour.
const BID_ROOM = 1.4;

export function buildSdl(spec: LaunchSpec): SDLInput {
  const img = IMAGES[spec.setup];
  let service: Record<string, unknown>;
  if (spec.setup === "custom" && spec.custom) service = { image: spec.custom.image, expose: [{ port: spec.custom.port, as: 80, to: [{ global: true }] }] };
  else if (spec.setup === "ubuntu-ssh" && spec.sshKey) service = { image: SSH_IMAGE, env: [`SSH_KEY=${spec.sshKey}`], command: ["bash", "-c"], args: [SSH_SCRIPT], expose: [{ port: 22, as: 22, to: [{ global: true }] }] };
  else if (spec.setup === "model" && spec.hf?.mode === "chat")
    service = { image: CHAT_IMAGE, env: [`HF_MODEL=hf.co/${spec.hf.repo}${spec.hf.tag ? `:${spec.hf.tag}` : ""}`, "NVIDIA_DRIVER_CAPABILITIES=compute,utility", "OLLAMA_CONTEXT_LENGTH=16384", "OLLAMA_FLASH_ATTENTION=1", "OLLAMA_KV_CACHE_TYPE=q8_0"], command: ["bash", "-c"], args: [CHAT_SCRIPT], expose: [{ port: 8080, as: 80, to: [{ global: true }] }] };
  else if (spec.setup === "model" && spec.hf?.mode === "api")
    service = { image: API_IMAGE, args: ["--model", spec.hf.repo, "--served-model-name", spec.hf.repo, "--api-key", spec.secret, "--max-model-len", "8192", "--gpu-memory-utilization", "0.9"], expose: [{ port: 8000, as: 80, to: [{ global: true }] }] };
  else if (img) service = { image: img.image, ...(img.env ? { env: img.env(spec.secret) } : {}), expose: [{ port: img.port, as: 80, to: [{ global: true }] }] };
  else throw new Error(`The ${spec.setup} setup can't be launched yet.`);
  // The customer's own secrets, added after the setup's variables so they can't replace them.
  if (spec.envSealed) {
    const own = unseal<Record<string, string>>(spec.envSealed);
    const set = new Set(((service.env as string[] | undefined) ?? []).map((e) => e.split("=")[0]));
    service.env = [...((service.env as string[] | undefined) ?? []), ...Object.entries(own).filter(([k]) => !set.has(k)).map(([k, v]) => `${k}=${v}`)];
  }
  const perBlock = Math.max(1, Math.floor((spec.maxUsdPerHour * BID_ROOM * 1_000_000) / BLOCKS_PER_HOUR));
  const gpu = spec.model ? { gpu: { units: spec.count, attributes: { vendor: { nvidia: [{ model: spec.model, ...(spec.ramGi ? { ram: `${spec.ramGi}Gi` } : {}) }] } } } } : {};
  return {
    version: "2.0",
    services: {
      app: service,
    },
    profiles: {
      compute: {
        app: {
          resources: {
            cpu: { units: spec.model ? 4 * spec.count : 1 },
            // A model is read through RAM on its way to the GPU, so a model machine gets
            // RAM and disk to match the model, or it runs out of memory while loading.
            memory: { size: spec.model ? `${Math.max(16 * spec.count, spec.hf?.sizeGb ? Math.ceil(spec.hf.sizeGb * 1.5 + 8) : 0)}Gi` : "2Gi" },
            storage: [{ size: spec.model ? `${Math.max(60, spec.hf?.sizeGb ? Math.ceil(spec.hf.sizeGb * 1.5 + 30) : 0)}Gi` : "10Gi" }],
            ...gpu,
          },
        },
      },
      placement: { dcloud: { pricing: { app: { denom: ACT_DENOM, amount: perBlock } } } },
    },
    deployment: { app: { dcloud: { profile: "app", count: 1 } } },
  } as unknown as SDLInput;
}

async function manifest(spec: LaunchSpec) {
  const built = generateManifest(buildSdl(spec));
  if (!built.ok) throw new Error(`Akash rejected the machine description: ${JSON.stringify(built.value)}`);
  return { ...built.value, hash: await generateManifestVersion(built.value.groups) };
}

type Sdk = ReturnType<typeof createChainNodeSDK>;
let cached: Promise<{ sdk: Sdk; owner: string; wallet: Secp256k1HdWallet }> | null = null;

// Connects once per server instance, using the first endpoints that answer.
export function client() {
  cached ??= connect().catch((e) => {
    cached = null;
    throw e;
  });
  return cached;
}

async function connect() {
  const mnemonic = process.env.AKASH_MNEMONIC;
  if (!mnemonic) throw new Error("AKASH_MNEMONIC is not set.");
  const wallet = await Secp256k1HdWallet.fromMnemonic(mnemonic, { prefix: "akash" });
  const [{ address: owner }] = await wallet.getAccounts();
  let rpc = "";
  for (const u of RPCS()) {
    try {
      const r = await fetch(`${u.replace(/\/$/, "")}/status`, { signal: AbortSignal.timeout(6000), cache: "no-store" });
      if ((await r.json())?.result?.node_info?.network) {
        rpc = u;
        break;
      }
    } catch {}
  }
  if (!rpc) throw new Error("None of the Akash RPC endpoints answered.");
  for (const u of GRPCS()) {
    try {
      const sdk = createChainNodeSDK({ query: { baseUrl: u }, tx: { signer: createStargateClient({ baseUrl: rpc, signerMnemonic: mnemonic }) } });
      await sdk.cosmos.bank.v1beta1.getBalance({ address: owner, denom: ACT_DENOM });
      console.log("akash connected", rpc, u);
      return { sdk, owner, wallet };
    } catch (e) {
      console.log("akash grpc skipped", u, e instanceof Error ? e.message : e);
    }
  }
  throw new Error("None of the Akash gRPC endpoints answered.");
}

// How much compute credit Velvet's own Akash wallet holds, in dollars.
export async function actBalanceUsd(): Promise<number> {
  const { sdk, owner } = await client();
  const r = await sdk.cosmos.bank.v1beta1.getBalance({ address: owner, denom: ACT_DENOM });
  return Number(r.balance?.amount ?? "0") / 1_000_000;
}

// Places the order. depositUsd is how much to set aside for the rental; the
// unused part comes back when the machine is closed.
export async function deploy(spec: LaunchSpec, depositUsd: number): Promise<AkashState> {
  const { sdk, owner } = await client();
  const { groupSpecs, hash } = await manifest(spec);
  const deposit = Math.max(MIN_DEPOSIT, Math.round(depositUsd * 1_000_000));
  const latest = await sdk.cosmos.base.tendermint.v1beta1.getLatestBlock({});
  const dseq = latest.block!.header!.height;
  await sdk.akash.deployment.v1beta4.createDeployment({
    id: { owner, dseq },
    groups: groupSpecs,
    hash,
    deposit: { amount: { denom: ACT_DENOM, amount: String(deposit) }, sources: [1] },
    reclamation: undefined,
  });
  return { spec, dseq: dseq.toString(), stage: "deployed", at: Date.now() };
}

// Providers use self-signed certificates, so the usual check is off here.
// The request is signed for one provider and carries nothing reusable.
function providerRequest(method: string, url: string, token: string, body?: string): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      {
        method,
        rejectUnauthorized: false,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(body ? { "Content-Length": Buffer.byteLength(body) } : {}) },
        timeout: 20000,
      },
      (res) => {
        let text = "";
        res.on("data", (c) => (text += c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, text }));
      },
    );
    req.on("timeout", () => req.destroy(new Error("The provider took too long to answer.")));
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

async function token(wallet: Secp256k1HdWallet, owner: string) {
  const now = Math.floor(Date.now() / 1000);
  return new JwtTokenManager(wallet).generateToken({ iss: owner, iat: now, nbf: now, exp: now + 600, version: "v1", leases: { access: "full" } });
}

export type Step =
  | { state: AkashState; ready: false; waiting: string }
  | { state: AkashState; ready: true; url: string; access: string };

// True when something is listening on that host and port.
export function answers(host: string, port: number): Promise<boolean> {
  return new Promise((done) => {
    const s = net.connect({ host, port, timeout: 6000 });
    const end = (ok: boolean) => (s.destroy(), done(ok));
    s.once("connect", () => end(true)).once("timeout", () => end(false)).once("error", () => end(false));
  });
}

// Moves a launch forward by one step. Call it every few seconds until ready.
// prefer: providers that ran this setup recently. Their copy of the image is
// probably still there, so the machine loads in seconds instead of minutes.
export async function advance(state: AkashState, prefer: string[] = [], avoid: string[] = []): Promise<Step> {
  const { sdk, owner, wallet } = await client();
  const dseq = BigInt(state.dseq);

  if (state.stage === "deployed") {
    const { bids } = await sdk.akash.market.v1beta5.getBids({ filters: { owner, dseq, gseq: 0, oseq: 0, provider: "", state: "open", bseq: 0 } });
    if (!bids.length) {
      const all = await sdk.akash.market.v1beta5.getBids({ filters: { owner, dseq, gseq: 0, oseq: 0, provider: "", state: "", bseq: 0 } }).then(
        (r) => r.bids.length,
        (e) => `error ${e instanceof Error ? e.message : e}`,
      );
      const open = await isOpen(state.dseq).catch((e) => `error ${e instanceof Error ? e.message : e}`);
      console.log("akash no open bids", state.dseq, "bids in any state:", all, "order open:", open, "age s:", Math.round((Date.now() - state.at) / 1000));
      return { state, ready: false, waiting: "Waiting for a provider to offer this GPU." };
    }
    // Where each bidding provider is. When the customer picked a region, only
    // offers from providers we know are there count.
    const places = await providerPlaces().catch(() => null);
    const where = (owner: string) => places?.get(owner)?.country ?? null;
    const usd = (b: { price?: { amount?: string } }) => (Number(b.price?.amount ?? 0) * BLOCKS_PER_HOUR) / 1_000_000;
    const inRegion = bids.map((b) => b.bid!).filter((b) => !state.spec.region || regionOf(where(b.id!.provider)) === state.spec.region);
    const priced = inRegion.filter((b) => usd(b) <= state.spec.maxUsdPerHour);
    // Providers whose GPU driver is too old to run models are passed over.
    const usable = priced.filter((b) => !avoid.includes(b.id!.provider));
    const seen: AkashState = { ...state, bidsSeen: bids.length, ...(inRegion.length ? { cheapestUsd: Math.min(...inRegion.map(usd)) } : {}) };
    if (!usable.length)
      return {
        state: seen,
        ready: false,
        waiting: priced.length
          ? "Waiting for a provider with an up-to-date GPU driver to offer this GPU."
          : inRegion.length
          ? "Providers are asking more than usual for this GPU right now. Waiting for one at the listed price."
          : `Waiting for a provider in ${REGIONS[state.spec.region!]} to offer this GPU.`,
      };
    usable.sort((a, b) => Number(a.price?.amount ?? 0) - Number(b.price?.amount ?? 0));
    // A warm provider wins if it's within 15% of the cheapest offer.
    const warm = usable.find((b) => prefer.includes(b.id!.provider) && usd(b) <= usd(usable[0]) * 1.15);
    const best = warm ?? usable[0];
    const bidId = best.id!;
    await sdk.akash.market.v1beta5.createLease({ bidId });
    const { provider } = await sdk.akash.provider.v1beta4.getProvider({ owner: bidId.provider });
    const host = provider!.hostUri.replace(/\/$/, "");
    const next: AkashState = { ...state, stage: "leased", provider: bidId.provider, host, gseq: bidId.gseq, oseq: bidId.oseq, costUsdPerHour: (Number(best.price?.amount ?? 0) * BLOCKS_PER_HOUR) / 1_000_000, ...(where(bidId.provider) ? { country: where(bidId.provider)! } : {}) };
    const { groups } = await manifest(state.spec);
    let put = { status: 0, text: "" };
    for (let i = 0; i < 3 && put.status !== 200 && put.status !== 201 && put.status !== 204; i++) {
      if (i) await sleep(3000);
      put = await providerRequest("PUT", `${host}/deployment/${state.dseq}/manifest`, await token(wallet, owner), manifestToSortedJSON(groups)).catch((e) => ({ status: 0, text: String(e) }));
    }
    if (put.status >= 300 || put.status === 0) throw new Error(`The provider refused the setup (${put.status} ${put.text.slice(0, 160)}).`);
    return { state: next, ready: false, waiting: next.country ? `Provider found in ${countryName(next.country)}. Loading your setup onto the machine.` : "Provider found. Loading your setup onto the machine." };
  }

  const st = await providerRequest("GET", `${state.host}/lease/${state.dseq}/${state.gseq}/${state.oseq}/status`, await token(wallet, owner));
  if (st.status === 200) {
    const body = JSON.parse(st.text);
    const app = body?.services?.app;
    const uri: string | undefined = app?.uris?.[0];
    if (state.spec.setup === "ubuntu-ssh") {
      // SSH has no web address: the provider hands out a host and a port instead.
      const fp = (body?.forwarded_ports?.app ?? []).find((p: { port: number }) => p.port === 22);
      if (app && app.available >= 1 && fp?.host && fp?.externalPort && (await answers(fp.host, fp.externalPort)))
        return { state, ready: true, url: `ssh://root@${fp.host}:${fp.externalPort}`, access: `In a terminal, run: ssh root@${fp.host} -p ${fp.externalPort}` };
      return { state, ready: false, waiting: "Setting up SSH on the machine. This takes a minute or two." };
    }
    if (app && app.available >= 1 && uri) {
      const mdl = state.spec.hf;
      const img =
        state.spec.setup === "model" && mdl
          ? mdl.mode === "api"
            ? { path: () => "/docs", access: (s: string) => `OpenAI-style API at http://${uri}/v1 with the key ${s}. Model name: ${mdl.repo}. The link opens its docs.` }
            : { access: () => `Make an account on the first screen; the first account owns this machine. ${mdl.repo} downloads in the background and shows up in the model list when it's ready.` }
          : (IMAGES[state.spec.setup] ?? { access: () => "This is your own image, so its sign-in is whatever you built into it." });
      // The provider says it's up; make sure the setup itself answers before the clock starts.
      const live = await fetch(`http://${uri}/`, { redirect: "manual", signal: AbortSignal.timeout(8000), cache: "no-store" }).then(
        (r) => r.status < 500,
        () => false,
      );
      if (live) return { state, ready: true, url: `http://${uri}${"path" in img && img.path ? img.path(state.spec.secret) : ""}`, access: img.access(state.spec.secret) };
    }
  }
  return { state, ready: false, waiting: "Loading your setup onto the machine. Big setups take a few minutes." };
}

// Ends the rental. Safe to call twice: a rental that's already closed is fine.
export async function close(dseq: string): Promise<void> {
  const { sdk, owner } = await client();
  try {
    await sdk.akash.deployment.v1beta4.closeDeployment({ id: { owner, dseq: BigInt(dseq) } });
  } catch (e) {
    if (!(await isOpen(dseq).catch(() => true))) return;
    throw e;
  }
}

// Whether Akash still has this rental running. It closes by itself when the
// deposit runs out.
export async function isOpen(dseq: string): Promise<boolean> {
  const { sdk, owner } = await client();
  const r = await sdk.akash.deployment.v1beta4.getDeployment({ id: { owner, dseq: BigInt(dseq) } });
  return r.deployment?.state === 1;
}

// How busy the machine's GPUs are right now, from 0 to 100 (the busiest card),
// or null when it can't be read. Runs nvidia-smi inside the machine through
// the provider's shell, the same way the Akash command line does it. Frames
// come back with a first byte saying what they are: 100 output, 101 errors,
// 102 the result, 103 a failure.
export interface GpuStats {
  use: number; // busiest card, percent
  memUsedMb: number; // all cards together
  memTotalMb: number;
  tempC: number; // hottest card
}
export async function gpuUse(state: AkashState): Promise<number | null> {
  return (await gpuStats(state))?.use ?? null;
}
// Runs one command inside a leased machine through the provider's shell, the
// way the Akash command line does it, and returns its output. Frames come back
// with a first byte saying what they are: 100 output, 101 errors, 102 the
// result (with the exit code), 103 a failure. argv is passed as separate
// values, never joined into a shell line.
export async function leaseExec(state: AkashState, argv: string[], timeoutMs = 15000): Promise<{ code: number | null; out: string; err: string }> {
  if (state.stage !== "leased" || !state.host || state.gseq == null || state.oseq == null) return { code: null, out: "", err: "not leased" };
  const { wallet, owner } = await client();
  const q = new URLSearchParams({ stdin: "0", tty: "0", podIndex: "0", service: "app" });
  argv.forEach((a, i) => q.set(`cmd${i}`, a));
  const url = `${state.host.replace(/^https/, "wss")}/lease/${state.dseq}/${state.gseq}/${state.oseq}/shell?${q}`;
  const jwt = await token(wallet, owner);
  return new Promise((resolve) => {
    let out = "";
    let err = "";
    let done = false;
    const end = (code: number | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        ws.terminate();
      } catch {}
      resolve({ code, out, err });
    };
    const ws = new WebSocket(url, { rejectUnauthorized: false, headers: { Authorization: `Bearer ${jwt}` }, handshakeTimeout: 10000 });
    const timer = setTimeout(() => end(null), timeoutMs);
    ws.on("message", (data: Buffer) => {
      const buf = Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer);
      if (!buf.length) return;
      if (buf[0] === 100) out += buf.subarray(1).toString("utf8");
      else if (buf[0] === 101) err += buf.subarray(1).toString("utf8");
      else if (buf[0] === 102) {
        let code = 1;
        try {
          code = JSON.parse(buf.subarray(1).toString("utf8")).exit_code ?? 1;
        } catch {}
        end(code);
      } else if (buf[0] === 103) end(null);
    });
    ws.on("close", () => end(null));
    ws.on("error", () => end(null));
  });
}

// One line per card: "87, 10240, 24576, 61".
// The chat setup's model runner only uses a GPU whose NVIDIA driver is this
// version or newer. On an older one it silently runs the model on the CPU.
// The last `tail` lines the machine's app has printed, read from the provider's
// log stream without following it. Each frame is JSON: { name, message }.
export async function leaseLogs(state: AkashState, tail = 200, timeoutMs = 8000): Promise<string[] | null> {
  if (state.stage !== "leased" || !state.host || state.gseq == null || state.oseq == null) return null;
  const { wallet, owner } = await client();
  const q = new URLSearchParams({ follow: "false", tail: String(Math.min(1000, Math.max(1, tail))), service: "app" });
  const url = `${state.host.replace(/^https/, "wss")}/lease/${state.dseq}/${state.gseq}/${state.oseq}/logs?${q}`;
  const jwt = await token(wallet, owner);
  return new Promise((resolve) => {
    const lines: string[] = [];
    let done = false;
    const end = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try {
        ws.terminate();
      } catch {}
      resolve(lines.slice(-tail));
    };
    const ws = new WebSocket(url, { rejectUnauthorized: false, headers: { Authorization: `Bearer ${jwt}` }, handshakeTimeout: 8000 });
    const timer = setTimeout(end, timeoutMs);
    ws.on("message", (data: Buffer) => {
      const text = (Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer)).toString("utf8");
      try {
        const j = JSON.parse(text);
        if (typeof j.message === "string") lines.push(j.message.replace(/\n$/, ""));
      } catch {
        if (text.trim()) lines.push(text.trim());
      }
    });
    ws.on("close", end);
    ws.on("error", end);
  });
}

export const MIN_DRIVER = 550;
export async function driverVersion(state: AkashState): Promise<number | null> {
  const r = await leaseExec(state, ["nvidia-smi", "--query-gpu=driver_version", "--format=csv,noheader"]);
  const v = parseInt(r.out.trim().split("\n")[0] ?? "", 10);
  return Number.isFinite(v) && v > 0 ? v : null;
}

// How far a chat machine's model download has got: whether Ollama lists the
// model yet, and how many bytes are on disk so far.
export async function modelProgress(state: AkashState): Promise<{ ready: boolean; bytes: number } | null> {
  const r = await leaseExec(state, ["sh", "-c", 'ollama list 2>/dev/null | grep -c "hf.co/"; du -sb "${OLLAMA_MODELS:-$HOME/.ollama/models}" 2>/dev/null | cut -f1']);
  const [n, b] = r.out.trim().split("\n").map((x) => parseInt(x.trim(), 10));
  if (!Number.isFinite(n)) return null;
  return { ready: n > 0, bytes: Number.isFinite(b) ? b : 0 };
}

export async function gpuStats(state: AkashState): Promise<GpuStats | null> {
  if (state.supplier === "vast" && state.vastId) {
    const { vastGet } = await import("./vast");
    const i = await vastGet(state.vastId).catch(() => null);
    if (!i || i.gpu_util == null) return null;
    const total = Number((i as { gpu_totalram?: number }).gpu_totalram ?? 0);
    return { use: Math.round(Number(i.gpu_util)), memUsedMb: total && Number(i.vmem_usage) <= 1 ? Math.round(Number(i.vmem_usage) * total) : 0, memTotalMb: total, tempC: Math.round(Number(i.gpu_temp ?? 0)) };
  }
  const r = await leaseExec(state, ["nvidia-smi", "--query-gpu=utilization.gpu,memory.used,memory.total,temperature.gpu", "--format=csv,noheader,nounits"]);
  if (r.code !== 0 && !r.out) return null;
  const rows = r.out.split("\n").map((l) => l.split(",").map((x) => parseInt(x.trim(), 10))).filter((x) => x.length >= 4 && x.every(Number.isFinite) && x[0] >= 0 && x[0] <= 100);
  if (!rows.length) return null;
  return { use: Math.max(...rows.map((x) => x[0])), memUsedMb: rows.reduce((n, x) => n + x[1], 0), memTotalMb: rows.reduce((n, x) => n + x[2], 0), tempC: Math.max(...rows.map((x) => x[3])) };
}

// ACT pays for rentals, but it can't be sent between wallets: it's minted by
// burning AKT from the same wallet. So Velvet keeps its own ACT topped up: when
// ACT is under ACT_LOW, it burns spare AKT for more, always keeping AKT_KEEP AKT
// back for transaction fees. New ACT shows up at the chain's next epoch.
const ACT_LOW = Number(process.env.AKASH_ACT_LOW) || 15;
const AKT_KEEP = Number(process.env.AKASH_AKT_KEEP) || 20;
const MINT_MAX_AKT = 100; // the most burned in one go
export async function walletState(): Promise<{ act: number; akt: number }> {
  const { sdk, owner } = await client();
  const [a, k] = await Promise.all([
    sdk.cosmos.bank.v1beta1.getBalance({ address: owner, denom: ACT_DENOM }),
    sdk.cosmos.bank.v1beta1.getBalance({ address: owner, denom: "uakt" }),
  ]);
  return { act: Number(a.balance?.amount ?? "0") / 1e6, akt: Number(k.balance?.amount ?? "0") / 1e6 };
}
export async function topUpAct(): Promise<{ act: number; akt: number; burnedAkt: number }> {
  const w = await walletState();
  if (w.act >= ACT_LOW) return { ...w, burnedAkt: 0 };
  const burn = Math.min(MINT_MAX_AKT, Math.floor((w.akt - AKT_KEEP) * 100) / 100);
  if (burn < 1) return { ...w, burnedAkt: 0 };
  const { sdk, owner } = await client();
  await sdk.akash.bme.v1.mintACT({ owner, to: owner, coinsToBurn: { denom: "uakt", amount: String(Math.round(burn * 1e6)) } });
  return { ...w, burnedAkt: burn };
}
