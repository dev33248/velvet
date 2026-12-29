// Vast.ai as a second GPU supplier, next to Akash. Velvet holds one prepaid Vast
// account (VAST_API_KEY) and rents single machines from it for customers.
// Each machine runs the same images as on Akash, started with Vast's "args"
// run type so the image's own entrypoint runs, and the setup's port mapped out.
import { IMAGES, type LaunchSpec } from "./akash";
import { unseal } from "./secrets";

const unsealEnv = (box: string) => unseal<Record<string, string>>(box);

const BASE = "https://console.vast.ai/api/v0";
const DISK_GB = 60;
// Vast GPU names for each Velvet card id.
export const VAST_NAMES: Record<string, string[]> = {
  t4: ["Tesla T4"],
  rtx3090: ["RTX 3090"],
  rtx3090ti: ["RTX 3090 Ti"],
  rtx4000ada: ["RTX 4000Ada"],
  rtx4080: ["RTX 4080"],
  rtx4090: ["RTX 4090"],
  rtx5090: ["RTX 5090"],
  a100: ["A100 PCIE", "A100 SXM4", "A100X"],
  h100: ["H100 SXM", "H100 PCIE", "H100 NVL"],
};
const MODEL_OF = new Map(Object.entries(VAST_NAMES).flatMap(([m, names]) => names.map((n) => [n, m] as const)));
// Setups that run the same on Vast. The rest stay on Akash for now.
export const VAST_SETUPS = new Set(["jupyter", "ubuntu-ssh", "chat", "desktop", "image-gen"]);
export const vastOn = () => !!process.env.VAST_API_KEY && process.env.VAST_OFF !== "1";

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const r = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${process.env.VAST_API_KEY}`, "content-type": "application/json", ...(init.headers ?? {}) },
    cache: "no-store",
    signal: init.signal ?? AbortSignal.timeout(15000),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`Vast ${init.method ?? "GET"} ${path.split("?")[0]} returned ${r.status}: ${text.slice(0, 200)}`);
  return (text ? JSON.parse(text) : {}) as T;
}

export interface VastOffer {
  id: number;
  model: string; // Velvet card id
  count: number;
  memoryGb: number;
  usdPerHour: number; // what Vast charges us for the whole machine, storage included
  country: string | null;
}

let cache: { at: number; offers: VastOffer[] } | null = null;
let funded: { at: number; ok: boolean; err?: string } | null = null;
export const vastFundedError = () => funded?.err ?? null;
export const VAST_MIN_CREDIT = 5;
// True when Velvet's Vast account has enough credit to rent. Checked once a minute.
export async function vastFunded(): Promise<boolean> {
  if (funded && Date.now() - funded.at < 60_000) return funded.ok;
  let err: string | undefined;
  const ok = (await vastCredit().catch((e) => ((err = String((e as Error).message).replace(/Bearer\s+\S+/g, "").slice(0, 120)), 0))) >= VAST_MIN_CREDIT;
  funded = { at: Date.now(), ok, err };
  return ok;
}
// Machines that are free right now with a good record, cheapest first.
// Listed only while the account can actually pay for them.
export async function vastOffers(opts: { evenUnfunded?: boolean } = {}): Promise<VastOffer[]> {
  if (!vastOn()) return [];
  if (!opts.evenUnfunded && !(await vastFunded())) return [];
  if (cache && Date.now() - cache.at < 60_000) return cache.offers;
  const q = {
    verified: { eq: true },
    external: { eq: false },
    rentable: { eq: true },
    rented: { eq: false },
    gpu_name: { in: [...MODEL_OF.keys()] },
    reliability2: { gte: 0.97 },
    direct_port_count: { gte: 2 },
    cuda_max_good: { gte: 12.4 },
    inet_down: { gte: 200 },
    disk_space: { gte: DISK_GB },
    type: "on-demand",
    order: [["dph_total", "asc"]],
    limit: 400,
    allocated_storage: DISK_GB,
  };
  const r = await api<{ offers: Record<string, unknown>[] }>("/bundles/", { method: "POST", body: JSON.stringify(q) });
  const offers = (r.offers ?? [])
    .map((o) => ({
      id: Number(o.id),
      model: MODEL_OF.get(String(o.gpu_name)) ?? "",
      count: Number(o.num_gpus),
      memoryGb: Math.round(Number(o.gpu_ram) / 1024),
      usdPerHour: Number(o.dph_total),
      country: typeof o.geolocation === "string" ? (o.geolocation.match(/,\s*([A-Z]{2})$/)?.[1] ?? null) : null,
    }))
    .filter((o) => o.model && o.id && o.count >= 1 && o.usdPerHour > 0);
  cache = { at: Date.now(), offers };
  return offers;
}

// The cheapest free machine with exactly this many of this card, within a price.
export function vastPick(offers: VastOffer[], model: string, count: number, maxUsdPerHour: number, memoryGb?: number): VastOffer | null {
  return offers.find((o) => o.model === model && o.count === count && (!memoryGb || Math.abs(o.memoryGb - memoryGb) <= 2) && o.usdPerHour <= maxUsdPerHour) ?? null;
}

export async function vastCredit(): Promise<number> {
  const r = await api<{ credit?: number; balance?: number }>("/users/current");
  return Number(r.credit ?? r.balance ?? 0);
}

// What runs on the machine, and which port is the way in.
export function vastRun(spec: LaunchSpec): { image: string; args: string[]; env: Record<string, string>; port: number } {
  const own = spec.envSealed ? unsealEnv(spec.envSealed) : {};
  const port = (p: number) => ({ [`-p ${p}:${p}`]: "1" });
  if (spec.setup === "jupyter")
    return { image: IMAGES.jupyter!.image, args: ["start-notebook.py", `--IdentityProvider.token=${spec.secret}`, "--ServerApp.ip=0.0.0.0", "--ServerApp.port=8888"], env: { ...own, JUPYTER_TOKEN: spec.secret, ...port(8888) }, port: 8888 };
  if (spec.setup === "ubuntu-ssh" && spec.sshKey)
    return {
      image: "nvidia/cuda:12.4.1-runtime-ubuntu22.04",
      args: ["bash", "-c", 'export DEBIAN_FRONTEND=noninteractive; apt-get update -qq && apt-get install -y -qq openssh-server > /dev/null && mkdir -p /run/sshd /root/.ssh && chmod 700 /root/.ssh && printf "%s\\n" "$SSH_KEY" > /root/.ssh/authorized_keys && chmod 600 /root/.ssh/authorized_keys && exec /usr/sbin/sshd -D -o PasswordAuthentication=no -o PermitRootLogin=prohibit-password'],
      env: { ...own, SSH_KEY: spec.sshKey, ...port(22) },
      port: 22,
    };
  // The desktop image starts its services from its own /init; the command just keeps the machine up.
  if (spec.setup === "desktop") return { image: IMAGES.desktop!.image, args: ["sleep", "infinity"], env: { ...own, CUSTOM_USER: "velvet", PASSWORD: spec.secret, ...port(3000) }, port: 3000 };
  if (spec.setup === "image-gen") return { image: IMAGES["image-gen"]!.image, args: ["bash", "/runner-scripts/entrypoint.sh"], env: { ...own, ...port(8188) }, port: 8188 };
  if (spec.setup === "chat") return { image: IMAGES.chat!.image, args: ["bash", "-c", "cd /app/backend && exec bash start.sh"], env: { ...own, ...port(8080) }, port: 8080 };
  throw new Error(`The ${spec.setup} setup doesn't run on Vast yet.`);
}

export async function vastCreate(offerId: number, spec: LaunchSpec, label: string): Promise<number> {
  const run = vastRun(spec);
  const r = await api<{ success?: boolean; new_contract?: number }>(`/asks/${offerId}/`, {
    method: "PUT",
    body: JSON.stringify({ client_id: "me", image: run.image, env: run.env, disk: DISK_GB, label, runtype: "args", args: run.args, cancel_unavail: true }),
  });
  if (!r.success || !r.new_contract) throw new Error("Vast didn't accept the order.");
  return r.new_contract;
}

export interface VastInstance {
  actual_status?: string | null;
  intended_status?: string | null;
  status_msg?: string | null;
  public_ipaddr?: string | null;
  ports?: Record<string, { HostIp?: string; HostPort?: string }[]> | null;
  dph_total?: number;
  gpu_util?: number | null;
  gpu_temp?: number | null;
  vmem_usage?: number | null;
  geolocation?: string | null;
}
export async function vastGet(id: number): Promise<VastInstance | null> {
  const r = await api<{ instances?: VastInstance | null }>(`/instances/${id}/?owner=me`);
  return r.instances ?? null;
}
export async function vastDestroy(id: number): Promise<void> {
  await api(`/instances/${id}/`, { method: "DELETE", body: "{}" });
}

// The address the customer opens, once the setup's port is mapped out.
export function vastAddress(inst: VastInstance, spec: LaunchSpec): { url: string; access: string; host: string; port: number } | null {
  const run = vastRun(spec);
  const ip = inst.public_ipaddr?.trim();
  const hp = Number(inst.ports?.[`${run.port}/tcp`]?.[0]?.HostPort);
  if (!ip || !hp) return null;
  if (spec.setup === "ubuntu-ssh") return { url: `ssh://root@${ip}:${hp}`, access: `In a terminal, run: ssh root@${ip} -p ${hp}`, host: ip, port: hp };
  const img = IMAGES[spec.setup]!;
  return { url: `http://${ip}:${hp}${img.path ? img.path(spec.secret) : ""}`, access: img.access(spec.secret), host: ip, port: hp };
}
