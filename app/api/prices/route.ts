import { NextResponse } from "next/server";
import { fetchOffers } from "@/lib/prices";
import { db } from "@/lib/server";
import { priceHistory } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Hourly prices change slowly, so one read of the log serves five minutes of visits.
let kept: { at: number; history: Record<string, number[]> } | null = null;

// The GPUs Velvet can sell right now, with Velvet's price per card per hour
// and how each price has moved over the last week.
export async function GET() {
  try {
    const offers = await fetchOffers();
    if (!kept || Date.now() - kept.at > 300_000) {
      try {
        kept = { at: Date.now(), history: await priceHistory(await db(), offers) };
      } catch {
        // The price list still works without its history.
      }
    }
    return NextResponse.json({ offers: offers.map(({ akashUsdPerHour: _cost, ...o }) => ({ ...o, history: kept?.history[`${o.model}-${o.memoryGb}`] ?? [] })) });
  } catch {
    return NextResponse.json({ error: "The GPU market can't be reached right now." }, { status: 503 });
  }
}
