import { SETUPS, type SetupId } from "./catalog";
import type { GpuOffer } from "./prices";

// What we understood from the customer's message.
export interface Job {
  setup: SetupId;
  memoryGb: number; // GPU memory the job needs in total
  hours: number;
  wantsModel?: string; // a card the customer named, e.g. "h100"
  why: string; // one plain line on how the memory figure was reached
}

export interface Recommendation {
  setup: { id: SetupId; name: string };
  gpu: { model: string; name: string; memoryGb: number };
  count: number;
  hours: number;
  usdPerHour: number; // all cards together
  totalUsd: number;
  why: string;
  notes: string[];
}

const NAMED: [RegExp, string][] = [
  [/\bh100\b/i, "h100"],
  [/\ba100\b/i, "a100"],
  [/\b5090\b/, "rtx5090"],
  [/\b4090\b/, "rtx4090"],
  [/\b3090\b/, "rtx3090"],
  [/\bt4\b/i, "t4"],
];

export function parseHours(text: string): number {
  const t = text.toLowerCase();
  const d = t.match(/(\d+(?:\.\d+)?)\s*(?:days?|d\b)/);
  if (d) return Math.min(24 * 30, Math.ceil(Number(d[1]) * 24));
  const h = t.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h\b)/);
  if (h) return Math.max(1, Math.ceil(Number(h[1])));
  if (/\ba week\b|\bone week\b/.test(t)) return 168;
  if (/\ba day\b|\bone day\b|\ball day\b/.test(t)) return 24;
  if (/\btonight\b|\bovernight\b/.test(t)) return 8;
  if (/\ban hour\b|\bone hour\b/.test(t)) return 1;
  return 2;
}

// Reads a model size like "70b" or "7 billion".
function paramsBillion(t: string): number | undefined {
  const m = t.match(/(\d+(?:\.\d+)?)\s*(?:b\b|billion)/);
  return m ? Number(m[1]) : undefined;
}

export function parseJob(text: string): Job {
  const t = text.toLowerCase();
  const hours = parseHours(t);
  const wantsModel = NAMED.find(([re]) => re.test(t))?.[1];
  const b = paramsBillion(t);

  if (/fine-?tun|train|lora/.test(t)) {
    const size = b ?? 8;
    return { setup: "jupyter", hours, wantsModel, memoryGb: Math.ceil(size * 1.5 + 8), why: `Fine-tuning a ${size}B model needs room for the model plus training data in memory.` };
  }
  if (/video/.test(t)) return { setup: "image-gen", hours, wantsModel, memoryGb: 48, why: "Video models are heavy and want a lot of GPU memory." };
  if (/flux/.test(t)) return { setup: "image-gen", hours, wantsModel, memoryGb: 24, why: "Flux runs comfortably with 24 GB of GPU memory." };
  if (/sdxl|stable diffusion|image|picture|art\b|comfy/.test(t)) return { setup: "image-gen", hours, wantsModel, memoryGb: 16, why: "Image models like SDXL run well with 16 GB of GPU memory." };
  if (b !== undefined || /llm|llama|mistral|qwen|deepseek|gemma|chat ?bot|chat model|inference|ollama|vllm/.test(t)) {
    const size = b ?? 8;
    return { setup: "chat-model", hours, wantsModel, memoryGb: Math.ceil(size * 0.75 + 4), why: `A ${size}B model in its compressed form needs about ${Math.ceil(size * 0.75 + 4)} GB of GPU memory.` };
  }
  if (/jupyter|notebook|data science|pytorch|tensorflow|kaggle/.test(t)) return { setup: "jupyter", hours, wantsModel, memoryGb: 16, why: "16 GB of GPU memory covers most notebook work." };
  if (/desktop|blender|render|game|gaming|windows/.test(t)) return { setup: "desktop", hours, wantsModel, memoryGb: 24, why: "Rendering and desktop work run smoothly with 24 GB of GPU memory." };
  return { setup: "ubuntu-ssh", hours, wantsModel, memoryGb: 16, why: "A general-purpose machine with 16 GB of GPU memory is a safe start." };
}

export function recommend(job: Job, offers: GpuOffer[], minOrderUsd = 5): Recommendation | null {
  if (!offers.length) return null;
  const notes: string[] = [];
  let pick: GpuOffer | undefined;
  let count = 1;

  if (job.wantsModel) {
    pick = offers.filter((o) => o.model === job.wantsModel).sort((a, b) => b.memoryGb - a.memoryGb)[0];
    if (!pick) notes.push("The card you named has none free right now, so this is the closest match.");
    else count = Math.max(1, Math.ceil(job.memoryGb / pick.memoryGb));
  }
  if (!pick) {
    // Cheapest single card that fits.
    pick = offers.filter((o) => o.memoryGb >= job.memoryGb)[0];
    if (!pick) {
      // Nothing fits on one card: use several of whichever card gives the cheapest total.
      const ranked = offers
        .map((o) => ({ o, n: Math.ceil(job.memoryGb / o.memoryGb) }))
        .filter((x) => x.n <= x.o.available && x.n <= 8)
        .sort((a, b) => a.n * a.o.usdPerHour - b.n * b.o.usdPerHour);
      if (!ranked.length) return null;
      pick = ranked[0].o;
      count = ranked[0].n;
    }
  }
  if (count > pick.available) {
    notes.push(`Only ${pick.available} of these are free right now.`);
    count = pick.available;
  }

  const usdPerHour = Math.round(pick.usdPerHour * count * 100) / 100;
  let hours = job.hours;
  if (usdPerHour * hours < minOrderUsd) {
    hours = Math.ceil(minOrderUsd / usdPerHour);
    notes.push(`The smallest order is $${minOrderUsd}, so this covers ${hours} hours.`);
  }
  return {
    setup: { id: job.setup, name: SETUPS[job.setup].name },
    gpu: { model: pick.model, name: pick.name, memoryGb: pick.memoryGb },
    count,
    hours,
    usdPerHour,
    totalUsd: Math.round(usdPerHour * hours * 100) / 100,
    why: job.why,
    notes,
  };
}
