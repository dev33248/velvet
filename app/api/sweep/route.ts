import { NextResponse } from "next/server";
import { db, guard } from "@/lib/server";
import { bill, liveMachines, stop, toUsd } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Charges every running machine up to now and stops any whose owner has run
// out of credit. A scheduled job calls this every few minutes.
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
    const now = new Date();
    let charged = 0;
    let stopped = 0;
    for (const m of await liveMachines(sql)) {
      const r = await bill(sql, m.id, now);
      charged += r.charged;
      // Closing the Akash deployment goes here once launching is live.
      if (r.exhausted && (await stop(sql, m.id, now))) stopped++;
    }
    return NextResponse.json({ ok: true, chargedUsd: toUsd(charged), stopped });
  });
}
