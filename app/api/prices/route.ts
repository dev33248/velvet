import { NextResponse } from "next/server";
import { fetchOffers } from "@/lib/prices";

export const runtime = "nodejs";

// The GPUs Velvet can sell right now, with Velvet's price per card per hour.
export async function GET() {
  try {
    const offers = await fetchOffers();
    return NextResponse.json({ offers: offers.map(({ akashUsdPerHour: _cost, ...o }) => o) });
  } catch {
    return NextResponse.json({ error: "The GPU market can't be reached right now." }, { status: 503 });
  }
}
