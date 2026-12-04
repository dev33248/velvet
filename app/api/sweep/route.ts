import { NextResponse } from "next/server";
import { gone, halt, shut, step } from "@/lib/launch";
import { db, guard } from "@/lib/server";
import { bill, liveMachines, startingMachines, toUsd, unclosedMachines } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Charges every running machine up to now, stops any whose owner has run out
// of credit, keeps starting machines moving, and closes Akash rentals that
// are over. A scheduled job calls this every few minutes.
//
// It is open to anyone on purpose: it only ever charges what is already owed
// and each second is charged once, so calling it more often changes nothing.
// The pause below just keeps a flood of calls off the database.
let last = 0;

export async function GET() {
  return guard(async () => {
    if (Date.now() - last < 15_000) return NextResponse.json({ ok: true, skipped: true });
    last = Date.now();
    const sql = await db();
    const live = process.env.LAUNCH_MODE === "live";
    const until = Date.now() + 45_000; // leave room to answer before the time limit
    let charged = 0;
    let stopped = 0;
    for (const m of await liveMachines(sql)) {
      const r = await bill(sql, m.id, new Date());
      charged += r.charged;
      if (r.exhausted) {
        if (await halt(sql, m.id, undefined, "Stopped because your credit ran out.")) stopped++;
      } else if (live && Date.now() < until && (await gone(m))) {
        if (await halt(sql, m.id, undefined, "The provider ended this rental, so we stopped charging.")) stopped++;
      }
    }
    let closed = 0;
    if (live) {
      for (const m of await startingMachines(sql)) if (Date.now() < until) await step(sql, m.id);
      for (const m of await unclosedMachines(sql)) if (Date.now() < until && (await shut(sql, m))) closed++;
    }
    return NextResponse.json({ ok: true, chargedUsd: toUsd(charged), stopped, closed });
  });
}
