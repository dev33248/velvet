import { NextResponse } from "next/server";
import { GPU_NAMES } from "@/lib/catalog";
import { vastFunded, vastFundedError, vastOffers, vastOn } from "@/lib/vast";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET: whether Vast.ai is switched on and selling, and the cheapest free machine for
// each card it has right now. No account details beyond whether it's funded.
export async function GET() {
  if (!vastOn()) return NextResponse.json({ on: false });
  try {
    const [funded, offers] = await Promise.all([vastFunded(), vastOffers({ evenUnfunded: true })]);
    const cards = new Map<string, { card: string; memoryGb: number; usdPerHour: number; free: number }>();
    for (const o of offers.filter((x) => x.count === 1)) {
      const k = `${o.model}-${o.memoryGb}`, c = cards.get(k);
      if (!c) cards.set(k, { card: GPU_NAMES[o.model] ?? o.model, memoryGb: o.memoryGb, usdPerHour: o.usdPerHour, free: 1 });
      else { c.free++; c.usdPerHour = Math.min(c.usdPerHour, o.usdPerHour); }
    }
    return NextResponse.json({ on: true, funded, selling: funded, ...(vastFundedError() ? { creditCheck: "failed" } : {}), machines: offers.length, cards: [...cards.values()].sort((a, b) => a.usdPerHour - b.usdPerHour) });
  } catch (e) {
    return NextResponse.json({ on: true, error: String((e as Error).message).slice(0, 200) }, { status: 502 });
  }
}
