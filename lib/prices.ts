import { GPU_NAMES } from "./catalog";

export interface GpuOffer {
  model: string; // akash model id, e.g. "h100"
  name: string; // display name
  memoryGb: number; // GPU memory per card
  available: number; // cards free right now
  akashUsdPerHour: number; // what Akash providers charge, per card
  usdPerHour: number; // what Velvet charges, per card
}

const AKASH_PRICES_URL = "https://console-api.akash.network/v1/gpu-prices";

export function markup(): number {
  const m = Number(process.env.VELVET_MARKUP);
  return Number.isFinite(m) && m >= 1 ? m : 1.25;
}

interface AkashModel {
  model: string;
  ram: string;
  availability?: { total: number; available: number };
  price?: { weightedAverage?: number; avg?: number; med?: number } | null;
}

// GPUs Akash lists as free but that got no offers from any provider when
// checked on 2026-12-04. Hidden until a price check shows real offers again.
const hidden = () => (process.env.HIDDEN_GPUS ?? "rtx4080,rtx4090").split(",").map((x) => x.trim()).filter(Boolean);

// Turns Akash's price list into the offers Velvet can sell.
export function toOffers(models: AkashModel[], mk = markup(), withEmpty = false): GpuOffer[] {
  const best = new Map<string, GpuOffer>();
  for (const m of models) {
    const name = GPU_NAMES[m.model];
    if (hidden().includes(m.model)) continue;
    const price = m.price?.weightedAverage ?? m.price?.avg ?? m.price?.med;
    const memoryGb = parseInt(m.ram, 10);
    const available = m.availability?.available ?? 0;
    if (!name || !price || price <= 0 || !memoryGb || (available <= 0 && !withEmpty)) continue;
    const offer: GpuOffer = {
      model: m.model,
      name,
      memoryGb,
      available,
      akashUsdPerHour: price,
      usdPerHour: Math.ceil(price * mk * 100) / 100,
    };
    const key = `${m.model}-${memoryGb}`;
    const prev = best.get(key);
    // Same card listed twice (e.g. two interfaces): keep the cheaper one, add the stock.
    if (!prev) best.set(key, offer);
    else best.set(key, { ...(prev.usdPerHour <= offer.usdPerHour ? prev : offer), available: prev.available + available });
  }
  return [...best.values()].sort((a, b) => a.usdPerHour - b.usdPerHour);
}

export async function fetchOffers(): Promise<GpuOffer[]> {
  const res = await fetch(AKASH_PRICES_URL, { next: { revalidate: 120 } });
  if (!res.ok) throw new Error(`Akash price list returned ${res.status}`);
  const data = (await res.json()) as { models?: AkashModel[] };
  return toOffers(data.models ?? []);
}

// Cards Akash lists with a price but none free right now, so people can wait for one.
export async function fetchSoldOut(): Promise<GpuOffer[]> {
  const res = await fetch(AKASH_PRICES_URL, { next: { revalidate: 120 } });
  if (!res.ok) throw new Error(`Akash price list returned ${res.status}`);
  const data = (await res.json()) as { models?: AkashModel[] };
  return toOffers(data.models ?? [], markup(), true).filter((o) => o.available <= 0);
}
