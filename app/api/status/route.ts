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
  let akashWallet: { act: number; akt: number; burnedAkt: number; at: string } | null = null;
  let walletNote: string | null = null;
  let recentFailures: { at: string; gpu: string; setup: string; detail: string }[] = [];
  try {
    const sql = await db();
    database = true;
    sweepAt = (await lastBeat(sql, "sweep"))?.toISOString() ?? null;
    for (const r of Object.values(await startRecord(sql))) (starts.ok += r.ok), (starts.failed += r.failed);
    // What the Akash wallet held at the last sweep: ACT pays rentals, AKT pays fees.
    const w = await sql(`SELECT value, at FROM meta WHERE key = 'akash-wallet'`);
    if (w[0]) akashWallet = { ...JSON.parse(w[0].value), at: new Date(w[0].at).toISOString() };
    walletNote = (await sql(`SELECT value FROM meta WHERE key = 'akash-wallet-error'`))[0]?.value ?? null;
    // The last few start failures with their real reason, so they can be fixed.
    recentFailures = (await sql(`SELECT created_at, gpu_model, setup, fail_detail FROM machines WHERE fail_detail IS NOT NULL ORDER BY created_at DESC LIMIT 5`)).map((r) => ({ at: new Date(r.created_at).toISOString(), gpu: r.gpu_model, setup: r.setup, detail: r.fail_detail }));
  } catch {
    database = false;
  }
  // The sweep runs every few minutes, so twenty quiet minutes means billing has stalled.
  const billing = !!sweepAt && Date.now() - new Date(sweepAt).getTime() < 20 * 60_000;
  return NextResponse.json({ ok: market.ok && database && billing, market, database, billing: { ok: billing, lastRun: sweepAt }, starts, recentFailures, akashWallet, walletNote, walletLow: !!akashWallet && (akashWallet.act < 10 || akashWallet.akt < 2), at: new Date().toISOString() }, { headers: { "cache-control": "no-store" } });
}
