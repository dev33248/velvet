import { NextResponse } from "next/server";
import { runAlerts } from "@/lib/alerts";
import { runOrders } from "@/lib/orders";
import { runIdle } from "@/lib/idle";
import { topUpAct } from "@/lib/akash";
import { gone, halt, settle, shut, step } from "@/lib/launch";
import { db, guard } from "@/lib/server";
import { liveMachines, startingMachines, toUsd, unclosedMachines, beat } from "@/lib/store";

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
    const done = await settle(sql, await liveMachines(sql));
    const charged = done.charged;
    let stopped = done.stopped;
    for (const m of done.still) {
      if (live && Date.now() < until && (await gone(m))) {
        if (await halt(sql, m.id, undefined, "The provider ended this rental, so we stopped charging.")) stopped++;
      }
    }
    let closed = 0;
    if (live) {
      for (const m of await startingMachines(sql)) if (Date.now() < until) await step(sql, m.id);
      for (const m of await unclosedMachines(sql)) if (Date.now() < until && (await shut(sql, m))) closed++;
    }
    const idle = live && Date.now() < until - 25_000 ? await runIdle(sql, until - 25_000).catch((e) => (console.error("idle failed", e), { checked: 0, stopped: 0 })) : { checked: 0, stopped: 0 };
    stopped += idle.stopped;
    // Keep enough ACT for new rentals, converted from the wallet's spare AKT.
    const wallet = live ? await topUpAct().catch((e) => (console.error("act top-up failed", e), null)) : null;
    if (wallet) await sql(`INSERT INTO beats (name, at) VALUES ('akash-wallet:' || $1, now()) ON CONFLICT (name) DO UPDATE SET at = now()`, [`${wallet.act.toFixed(2)}/${wallet.akt.toFixed(2)}/${wallet.burnedAkt}`]).catch(() => {});
    await beat(sql, "sweep").catch(() => {});
    const alerts = Date.now() < until ? await runAlerts(sql).catch(() => 0) : 0;
    const orders = Date.now() < until - 20_000 ? await runOrders(sql, until - 20_000).catch((e) => (console.error("orders failed", e), { filled: 0, expired: 0 })) : { filled: 0, expired: 0 };
    return NextResponse.json({ ok: true, chargedUsd: toUsd(charged), stopped, closed, alerts, orders, idle: idle.checked });
  });
}
