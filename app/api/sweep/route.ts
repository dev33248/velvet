import { NextResponse } from "next/server";
import { runAlerts } from "@/lib/alerts";
import { runTelegram } from "@/lib/telegram";
import { runOrders } from "@/lib/orders";
import { runWaitlist } from "@/lib/waitlist";
import { runSchedules } from "@/lib/scheduleRun";
import { autosaveWorkspaces, recover } from "@/lib/recover";
import { fetchOffers } from "@/lib/prices";
import { runIdle } from "@/lib/idle";
import { topUpAct, walletState } from "@/lib/akash";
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
        // The machine is gone, so there's nothing to save from it; recovery uses the last saved copy.
        if (await halt(sql, m.id, undefined, "The provider ended this rental, so we stopped charging.", { skipSave: true })) {
          stopped++;
          if (Date.now() < until - 20_000) await recover(sql, m).catch((e) => console.error("recover failed", m.id, e));
        }
      }
    }
    let closed = 0;
    if (live) {
      for (const m of await startingMachines(sql)) if (Date.now() < until) await step(sql, m.id);
      for (const m of await unclosedMachines(sql)) if (Date.now() < until && (await shut(sql, m))) closed++;
    }
    const idle = live && Date.now() < until - 25_000 ? await runIdle(sql, until - 25_000).catch((e) => (console.error("idle failed", e), { checked: 0, stopped: 0 })) : { checked: 0, stopped: 0 };
    stopped += idle.stopped;
    await beat(sql, "sweep").catch(() => {});
    // Keep enough ACT for new rentals, converted from the wallet's spare AKT.
    // Runs after billing is recorded, and gives up after 15 seconds so it can never hold billing up.
    if (live) {
      const limit = <T,>(p: Promise<T>) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error("timed out after 15 s")), 15_000))]);
      const w = await limit(walletState()).catch((e) => (beat(sql, "akash-wallet-error", `balance: ${String(e?.message ?? e).slice(0, 300)}`).catch(() => {}), null));
      if (w) {
        let note = "ok";
        const r = await limit(topUpAct()).catch((e) => ((note = `mint: ${String(e?.message ?? e).slice(0, 300)}`), null));
        await beat(sql, "akash-wallet", JSON.stringify(r ?? { ...w, burnedAkt: 0 })).catch(() => {});
        await beat(sql, "akash-wallet-error", note).catch(() => {});
      }
    }
    const alerts = Date.now() < until ? await runAlerts(sql).catch(() => 0) : 0;
    const telegram = Date.now() < until ? await runTelegram(sql).catch((e) => (console.error("telegram failed", e), 0)) : 0;
    const scheduled = Date.now() < until - 20_000 ? await runSchedules(sql, until - 20_000).catch((e) => (console.error("schedules failed", e), { started: 0, failed: 0 })) : { started: 0, failed: 0 };
    const autosaved = Date.now() < until - 55_000 ? await autosaveWorkspaces(sql, until).catch((e) => (console.error("autosave failed", e), 0)) : 0;
    const waits = Date.now() < until ? await fetchOffers().then((o) => runWaitlist(sql, o)).catch((e) => (console.error("waitlist failed", e), 0)) : 0;
    const orders = Date.now() < until - 20_000 ? await runOrders(sql, until - 20_000).catch((e) => (console.error("orders failed", e), { filled: 0, expired: 0 })) : { filled: 0, expired: 0 };
    // keeps vEarn's hourly share-price notes going even when nobody opens the page
    if (Date.now() < until - 10_000) await fetch(`${process.env.NEXT_PUBLIC_SITE_URL || "https://www.velvet.computer"}/api/earn`, { cache: "no-store" }).catch(() => {});
    return NextResponse.json({ ok: true, chargedUsd: toUsd(charged), stopped, closed, alerts, telegram, waits, scheduled, autosaved, orders, idle: idle.checked });
  });
}
