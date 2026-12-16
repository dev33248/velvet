import { NextResponse } from "next/server";
import { estimate, TASKS } from "@/lib/estimate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Velvet as a tool server for AI agents (Model Context Protocol, over plain
// HTTP). Each tool calls the same API the site uses, passing along the
// caller's own Authorization header, so an agent can do exactly what its
// wallet token allows and nothing more.
const VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const str = { type: "string" } as const;
const TOOLS = [
  { name: "list_gpus", description: "List the GPUs Velvet can rent right now, with price per hour in USD, GPU memory, how many are free, and the countries and regions they're in. No sign-in needed.", inputSchema: { type: "object", properties: {} } },
  {
    name: "estimate_job",
    description: "Rough time and cost for a job on every GPU that can run it. Tasks: sdxl (images), flux (images), whisper (hours of audio). No sign-in needed.",
    inputSchema: { type: "object", properties: { task: { type: "string", enum: TASKS.map((t) => t.id) }, amount: { type: "number", description: "How many images, or hours of audio." } }, required: ["task", "amount"] },
  },
  { name: "get_account", description: "The signed-in wallet's credit in USD and its machines, with status, address, location and cost so far. With an agent key, only that key's machines, plus `key`: its budget, what it has spent and what is left.", inputSchema: { type: "object", properties: {} } },
  {
    name: "rent_gpu",
    description: "Start a machine. Billing is per second from the moment it is running and comes out of the wallet's Velvet credit. Always pass capMinutes or capUsd unless told otherwise, so it stops itself.",
    inputSchema: {
      type: "object",
      properties: {
        model: { ...str, description: "GPU id from list_gpus, like rtx3090." },
        memoryGb: { type: "number", description: "GPU memory size from list_gpus, when a card comes in two sizes." },
        setup: { type: "string", enum: ["jupyter", "desktop", "chat", "image-gen", "ubuntu-ssh", "custom", "model"] },
        hf: { ...str, description: "For setup model: a public Hugging Face model link or owner/name. Check it first with check_model." },
        mode: { type: "string", enum: ["chat", "api"], description: "For setup model: chat (a chat page, needs a GGUF file) or api (an OpenAI-style API with vLLM, needs safetensors, one card)." },
        count: { type: "number", description: "How many cards. Default 1." },
        capMinutes: { type: "number", description: "Stop automatically after this many minutes." },
        capUsd: { type: "number", description: "Stop automatically after this much is spent." },
        idleMinutes: { type: "number", description: "Stop automatically once the GPU has sat idle (under 5% use) this many minutes. 10 to 1440." },
        region: { type: "string", enum: ["na", "eu", "asia"], description: "Only take a provider in North America, Europe, or Asia and Oceania. Leave out for anywhere, which starts fastest." },
        image: { ...str, description: "For setup custom: a public Docker image." },
        port: { type: "number", description: "For setup custom: the port the app listens on." },
        sshKey: { ...str, description: "For setup ubuntu-ssh: a public SSH key." },
      },
      required: ["model", "setup"],
    },
  },
  { name: "check_machine", description: "Move a starting machine forward and report whether it is running yet. Call every 10 to 15 seconds after rent_gpu until status is running or failed.", inputSchema: { type: "object", properties: { id: str }, required: ["id"] } },
  { name: "stop_machine", description: "Stop a running machine. Billing ends at that second.", inputSchema: { type: "object", properties: { id: str }, required: ["id"] } },
  {
    name: "place_limit_order",
    description: "Name the most you'll pay per hour for a GPU. Velvet rents it the first time the market price is at or under that, at the market price, and the machine stops itself after `minutes`. Good when the price now is too high.",
    inputSchema: {
      type: "object",
      properties: {
        model: { ...str, description: "GPU id from list_gpus, like rtx3090." },
        memoryGb: { type: "number", description: "GPU memory size, when a card comes in two sizes." },
        setup: { type: "string", enum: ["jupyter", "desktop", "chat", "image-gen"] },
        maxUsd: { type: "number", description: "The most to pay per hour, in USD." },
        minutes: { type: "number", description: "How long the machine runs once rented, then it stops itself." },
        validHours: { type: "number", description: "How long the order stays open. Default 24, most 168." },
      },
      required: ["model", "setup", "maxUsd", "minutes"],
    },
  },
  { name: "list_orders", description: "The signed-in wallet's limit orders with their status: open, filled, cancelled, expired or failed.", inputSchema: { type: "object", properties: {} } },
  { name: "cancel_order", description: "Cancel an open limit order.", inputSchema: { type: "object", properties: { id: str }, required: ["id"] } },
  {
    name: "check_model",
    description: "Check whether a public Hugging Face model fits a card before renting it: what it downloads and how much GPU memory it needs. No sign-in needed. With no model, lists the one-tap models.",
    inputSchema: { type: "object", properties: { model: { ...str, description: "A Hugging Face link or owner/name." }, mode: { type: "string", enum: ["chat", "api"] }, memoryGb: { type: "number", description: "The card's GPU memory, from list_gpus." } } },
  },
  { name: "save_files", description: "Pack a folder on a running machine into one .tar.gz (up to 500 MB) and get a download link that lasts 7 days. Do this before stop_machine: files on a stopped machine are deleted.", inputSchema: { type: "object", properties: { id: str, folder: { ...str, description: "Full path. Leave out for the setup's usual folder." } }, required: ["id"] } },
  { name: "gpu_stats", description: "Read the GPU inside a running machine: use percent, memory used and total, temperature.", inputSchema: { type: "object", properties: { id: str }, required: ["id"] } },
  { name: "set_idle_stop", description: "Stop a running machine once its GPU has sat idle (under 5% use) for some minutes. Pass minutes: null to turn it off.", inputSchema: { type: "object", properties: { id: str, minutes: { type: ["number", "null"] } }, required: ["id", "minutes"] } },
  { name: "extend_limit", description: "Push a running machine's automatic stop out by some minutes, or set one if it has none.", inputSchema: { type: "object", properties: { id: str, addMinutes: { type: "number" } }, required: ["id", "addMinutes"] } },
];

type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
const reply = (id: Rpc["id"], result: unknown) => ({ jsonrpc: "2.0", id, result });
const fail = (id: Rpc["id"], code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
const text = (value: unknown, isError = false) => ({ content: [{ type: "text", text: typeof value === "string" ? value : JSON.stringify(value) }], isError });

async function call(req: Request, name: string, a: Record<string, unknown>) {
  const origin = new URL(req.url).origin;
  const auth = req.headers.get("authorization");
  const api = async (path: string, body?: unknown, method?: string) => {
    const r = await fetch(origin + path, { method: method ?? (body ? "POST" : "GET"), headers: { ...(auth ? { authorization: auth } : {}), ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    return r.ok ? text(d) : text(d.error ?? `Velvet answered ${r.status}.`, true);
  };
  const needsAuth = () => (auth ? null : text("Sign in first: send an Authorization: Bearer token, either an agent key (vk_...) from the wallet owner or a token from POST /api/auth. See https://www.velvet.computer/agents", true));
  switch (name) {
    case "list_gpus":
      return api("/api/prices");
    case "estimate_job": {
      const task = TASKS.find((t) => t.id === a.task), amount = Number(a.amount);
      if (!task || !(amount > 0 && amount <= 1_000_000)) return text("Give a task (sdxl, flux or whisper) and an amount above zero.", true);
      const r = await fetch(origin + "/api/prices", { cache: "no-store" });
      const offers: { model: string; name: string; memoryGb: number; usdPerHour: number }[] = r.ok ? ((await r.json()).offers ?? []) : [];
      const rows = offers.map((o) => ({ o, e: estimate(task, amount, o.model, o.memoryGb, o.usdPerHour) })).filter((x) => x.e).sort((x, y) => x.e!.usd - y.e!.usd);
      return text({ note: "Rough estimates from public speed tests, not measured on Velvet.", task: task.label, amount, unit: task.unit, options: rows.map(({ o, e }) => ({ model: o.model, name: o.name, memoryGb: o.memoryGb, usdPerHour: o.usdPerHour, seconds: Math.round(e!.seconds), usd: Math.round(e!.usd * 100) / 100 })) });
    }
    case "get_account":
      return needsAuth() ?? api("/api/account");
    case "rent_gpu":
      return needsAuth() ?? api("/api/machines", { model: a.model, memoryGb: a.memoryGb, setup: a.setup, count: a.count ?? 1, capMinutes: a.capMinutes, capUsd: a.capUsd, hf: a.hf, mode: a.mode, idleMinutes: a.idleMinutes, region: a.region, image: a.image, port: a.port, sshKey: a.sshKey });
    case "check_machine":
      return needsAuth() ?? api("/api/machines", { advance: String(a.id ?? "") });
    case "stop_machine":
      return needsAuth() ?? api("/api/machines", { stop: String(a.id ?? "") });
    case "place_limit_order":
      return needsAuth() ?? api("/api/orders", { model: a.model, memoryGb: a.memoryGb, setup: a.setup, maxUsd: a.maxUsd, minutes: a.minutes, validHours: a.validHours });
    case "list_orders":
      return needsAuth() ?? api("/api/orders");
    case "cancel_order":
      return needsAuth() ?? api(`/api/orders?id=${encodeURIComponent(String(a.id ?? ""))}`, undefined, "DELETE");
    case "check_model":
      return api(`/api/hf?${new URLSearchParams({ ...(a.model ? { model: String(a.model) } : {}), mode: String(a.mode ?? "chat"), gb: String(a.memoryGb ?? 24) })}`);
    case "save_files":
      return needsAuth() ?? api("/api/machines", { save: String(a.id ?? ""), folder: a.folder });
    case "gpu_stats":
      return needsAuth() ?? api("/api/machines", { stats: String(a.id ?? "") });
    case "set_idle_stop":
      return needsAuth() ?? api("/api/machines", { idle: String(a.id ?? ""), minutes: a.minutes ?? null });
    case "extend_limit":
      return needsAuth() ?? api("/api/machines", { limit: String(a.id ?? ""), addMinutes: a.addMinutes });
    default:
      return null;
  }
}

async function handle(req: Request, m: Rpc) {
  if (m.method === "initialize") {
    const asked = String(m.params?.protocolVersion ?? "");
    return reply(m.id, { protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: "velvet", title: "Velvet", version: "1.0.0" }, instructions: "Velvet rents GPUs by the second. list_gpus and estimate_job need no sign-in. Everything else needs an Authorization: Bearer token: either a wallet sign-in token, or an agent key (vk_...) its owner made on My machines, a Pocket key that can only spend what its owner put in it. See https://www.velvet.computer/agents. Always set a limit when renting." });
  }
  if (m.method === "ping") return reply(m.id, {});
  if (m.method === "tools/list") return reply(m.id, { tools: TOOLS });
  if (m.method === "tools/call") {
    const out = await call(req, String(m.params?.name ?? ""), (m.params?.arguments as Record<string, unknown>) ?? {});
    return out ? reply(m.id, out) : fail(m.id, -32602, "Unknown tool.");
  }
  return fail(m.id, -32601, "Method not found.");
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json(fail(null, -32700, "That isn't JSON."), { status: 400 });
  const list: Rpc[] = Array.isArray(body) ? body.slice(0, 20) : [body];
  const out = [];
  for (const m of list) {
    if (m?.id === undefined || m.id === null) continue; // notifications get no answer
    out.push(await handle(req, m).catch(() => fail(m.id, -32603, "Velvet hit a problem. Try again.")));
  }
  if (!out.length) return new NextResponse(null, { status: 202 });
  return NextResponse.json(Array.isArray(body) ? out : out[0]);
}

// This server answers each request on its own and keeps no open stream.
export async function GET() {
  return new NextResponse(null, { status: 405, headers: { allow: "POST" } });
}
