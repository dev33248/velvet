import { NextResponse } from "next/server";
import { fetchOffers, fetchSoldOut } from "@/lib/prices";
import { countriesFor, regionOf } from "@/lib/places";
import { db } from "@/lib/server";
import { priceHistory, startRecord } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Hourly prices change slowly, so one read of the log serves five minutes of visits.
let kept: { at: number; history: Record<string, number[]>; starts: Awaited<ReturnType<typeof startRecord>> } | null = null;

// The GPUs Velvet can sell right now, with Velvet's price per card per hour
// and how each price has moved over the last week.
export async function GET() {
  try {
    const [offers, out] = await Promise.all([fetchOffers(), fetchSoldOut().catch(() => [])]);
    if (!kept || Date.now() - kept.at > 300_000) {
      try {
        const sql = await db();
        kept = { at: Date.now(), history: await priceHistory(sql, offers), starts: await startRecord(sql).catch(() => ({})) };
      } catch {
        // The price list still works without its history.
      }
    }
    // Where each card is, as two-letter country codes, most common first.
    // The provider list is big, so a slow first load doesn't hold up the prices.
    const none = () => [] as string[];
    const where = await Promise.race([countriesFor().catch(() => none), new Promise<typeof none>((r) => setTimeout(() => r(none), 4000))]);
    return NextResponse.json({ offers: offers.map(({ akashUsdPerHour: _cost, ...o }) => ({ ...o, countries: where(o.model, o.memoryGb), regions: [...new Set(where(o.model, o.memoryGb).map(regionOf).filter(Boolean))], history: kept?.history[`${o.model}-${o.memoryGb}`] ?? [], starts: kept?.starts[o.model] ?? null })),
      // None free right now: shown so people can ask to be told when one is.
      soldOut: out.map(({ model, name, memoryGb, usdPerHour }) => ({ model, name, memoryGb, usdPerHour })) });
  } catch {
    return NextResponse.json({ error: "The GPU market can't be reached right now." }, { status: 503 });
  }
}
