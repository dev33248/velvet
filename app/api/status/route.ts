import { NextResponse } from "next/server";
import { fetchOffers } from "@/lib/prices";
import { db } from "@/lib/server";
import { lastBeat, startRecord } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Whether each part of Velvet is working right now.
export async function GET() {
  const market = await fetchOffers().then((o) => ({ ok: o.length > 0, cards: o.length, free: o.reduce((n, x) => n + x.available, 0) })).catch(() => ({ ok: false, cards: 0, free: 0 }));
  let database = false, sweepAt: string | null = null, starts = { ok: 0, failed: 0 };
  try {
    const sql = await db();
    database = true;
    sweepAt = (await lastBeat(sql, "sweep"))?.toISOString() ?? null;
    for (const r of Object.values(await startRecord(sql))) (starts.ok += r.ok), (starts.failed += r.failed);
  } catch {
    database = false;
  }
  // The sweep runs every few minutes, so twenty quiet minutes means billing has stalled.
  const billing = !!sweepAt && Date.now() - new Date(sweepAt).getTime() < 20 * 60_000;
  return NextResponse.json({ ok: market.ok && database && billing, market, database, billing: { ok: billing, lastRun: sweepAt }, starts, at: new Date().toISOString() }, { headers: { "cache-control": "no-store" } });
}
