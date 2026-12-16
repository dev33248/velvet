// Where the GPUs are. Akash's public provider list says which country each
// provider is in (from its own settings, or its IP address when it set none)
// and which cards it has. The list is large, so it's kept for ten minutes.
export type RegionId = "na" | "eu" | "asia";
export const REGIONS: Record<RegionId, string> = { na: "North America", eu: "Europe", asia: "Asia and Oceania" };

const NA = new Set(["US", "CA", "MX"]);
const EU = new Set("AT BE BG CH CY CZ DE DK EE ES FI FR GB GR HR HU IE IS IT LI LT LU LV MT NL NO PL PT RO RS SE SI SK UA".split(" "));
const ASIA = new Set("AE AU BD CN HK ID IL IN JP KR MY NZ PH PK SA SG TH TR TW VN".split(" "));
export function regionOf(code: string | null): RegionId | null {
  if (!code) return null;
  if (NA.has(code)) return "na";
  if (EU.has(code)) return "eu";
  if (ASIA.has(code)) return "asia";
  return null;
}

let names: Intl.DisplayNames | null = null;
export function countryName(code: string): string {
  try {
    names ??= new Intl.DisplayNames(["en"], { type: "region" });
    const n = names.of(code) ?? code;
    return n === "United States" ? "the US" : n === "United Kingdom" ? "the UK" : n === "Netherlands" ? "the Netherlands" : n;
  } catch {
    return code;
  }
}

interface ProviderInfo {
  owner?: string;
  isOnline?: boolean;
  country?: string | null;
  ipCountryCode?: string | null;
  gpuModels?: { vendor?: string; model?: string; ram?: string }[];
}
export interface Place {
  country: string; // two-letter code
  models: { model: string; memoryGb: number }[];
}

const URL_ = "https://console-api.akash.network/v1/providers";
let kept: { at: number; byOwner: Map<string, Place> } | null = null;
let loading: Promise<Map<string, Place>> | null = null;

const code = (p: ProviderInfo) => {
  const c = (p.country ?? p.ipCountryCode ?? "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) ? c : null;
};

// Every online provider we know a country for, by its Akash address.
export async function providerPlaces(): Promise<Map<string, Place>> {
  if (kept && Date.now() - kept.at < 600_000) return kept.byOwner;
  loading ??= (async () => {
    try {
      const r = await fetch(URL_, { cache: "no-store", signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error(`providers ${r.status}`);
      const list = (await r.json()) as ProviderInfo[];
      const byOwner = new Map<string, Place>();
      for (const p of Array.isArray(list) ? list : []) {
        const c = code(p);
        if (!p.owner || !p.isOnline || !c) continue;
        const models = (p.gpuModels ?? []).filter((g) => g.vendor === "nvidia" && g.model).map((g) => ({ model: g.model!, memoryGb: parseInt(g.ram ?? "", 10) || 0 }));
        byOwner.set(p.owner, { country: c, models });
      }
      kept = { at: Date.now(), byOwner };
      return byOwner;
    } finally {
      loading = null;
    }
  })();
  try {
    return await loading;
  } catch (e) {
    if (kept) return kept.byOwner; // an old list beats none
    throw e;
  }
}

// The countries that have this card, most common first.
export async function countriesFor(): Promise<(model: string, memoryGb: number) => string[]> {
  const byOwner = await providerPlaces().catch(() => new Map<string, Place>());
  const count = new Map<string, Map<string, number>>();
  for (const p of byOwner.values())
    for (const g of p.models) {
      for (const k of [`${g.model}-${g.memoryGb}`, `${g.model}-*`]) {
        const m = count.get(k) ?? new Map<string, number>();
        m.set(p.country, (m.get(p.country) ?? 0) + 1);
        count.set(k, m);
      }
    }
  return (model, memoryGb) => {
    const m = count.get(`${model}-${memoryGb}`) ?? count.get(`${model}-*`);
    return m ? [...m.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c) : [];
  };
}
