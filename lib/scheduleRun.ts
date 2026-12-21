// Starts scheduled rentals that are due. Each one goes through POST
// /api/machines as its owner, with a two-minute session, so it gets the same
// checks, prices and limits as a rental started by hand.
import { serverSession } from "./server";
import { activeSchedules, claimRun, dueRun, noteRun } from "./schedules";
import type { Sql } from "./store";
import { tgSay } from "./telegram";

export async function runSchedules(sql: Sql, until: number): Promise<{ started: number; failed: number }> {
  const mode = process.env.LAUNCH_MODE ?? "off";
  if (mode !== "dry" && mode !== "live") return { started: 0, failed: 0 };
  const now = Date.now();
  let started = 0, failed = 0;
  for (const s of await activeSchedules(sql)) {
    if (Date.now() > until) break;
    const at = dueRun({ ...s, lastRunAt: s.lastRunAt ? Date.parse(s.lastRunAt) : null }, now);
    if (at == null || !(await claimRun(sql, s.id, at))) continue;
    const body = { ...s.spec, capMinutes: s.runMinutes, capUsd: null };
    let ok = false, note = "";
    try {
      const { POST } = await import("@/app/api/machines/route");
      const r = await POST(new Request("https://www.velvet.computer/api/machines", { method: "POST", headers: { authorization: `Bearer ${serverSession(s.wallet)}`, "content-type": "application/json" }, body: JSON.stringify(body) }));
      const d = await r.json().catch(() => ({}));
      ok = r.ok;
      note = ok ? `Started ${new Date(at).toISOString().slice(0, 16).replace("T", " ")} UTC at $${Number(d.usdPerHour ?? 0).toFixed(2)} an hour.` : String(d.error ?? "The machine didn't start.");
    } catch (e) {
      console.error("schedule run failed", e);
      note = "The machine didn't start. You weren't charged.";
    }
    await noteRun(sql, s.id, ok ? note : `Skipped: ${note}`);
    if (ok) started++;
    else {
      failed++;
      await tgSay(sql, s.wallet, `sched:${s.id}:${at}`, `Your scheduled ${s.gpu} didn't start. ${note}`, "/schedules");
    }
  }
  return { started, failed };
}
