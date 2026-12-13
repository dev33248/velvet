import { NextResponse } from "next/server";
import { fetchOffers } from "@/lib/prices";
import { db } from "@/lib/server";
import { publicStats } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

let kept: { at: number; body: unknown } | null = null;

// Velvet in numbers, for anyone. Counted from real rentals only.
export async function GET() {
  if (kept && Date.now() - kept.at < 30_000) return NextResponse.json(kept.body);
  try {
    const [s, offers] = await Promise.all([publicStats(await db()), fetchOffers().catch(() => [])]);
    const body = {
      running: s.running,
      rentals: s.rentals,
      rentalsToday: s.today,
      wallets: s.wallets,
      secondsSold: s.seconds,
      shortestSeconds: s.shortest,
      topModel: s.topModel,
      cardsFree: offers.reduce((n, o) => n + o.available, 0),
      cheapestUsdPerHour: offers.length ? Math.min(...offers.map((o) => o.usdPerHour)) : null,
      at: new Date().toISOString(),
    };
    kept = { at: Date.now(), body };
    return NextResponse.json(body);
  } catch {
    return NextResponse.json({ error: "The numbers can't be read right now." }, { status: 503 });
  }
}
