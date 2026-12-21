// "Tell me when it's free": a wallet waits on a GPU that has none free. Each
// sweep checks supply, and the first time enough are free the wallet hears
// about it on Telegram and on the site. Each wait is told once, then cleared.
import type { GpuOffer } from "./prices";
import type { Sql } from "./store";
import { tgSay } from "./telegram";

const w = (x: string) => x.toLowerCase();
export const WAIT_DAYS = 14;

export type Wait = { model: string; memoryGb: number; count: number; gpu: string; createdAt: string; freeAt: string | null };

export async function addWait(sql: Sql, wallet: string, v: { model: string; memoryGb: number; count: number; gpu: string }) {
  await sql(
    `INSERT INTO waitlist (wallet, model, memory_gb, count, gpu_name) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (wallet, model, memory_gb) DO UPDATE SET count = $4, gpu_name = $5, created_at = now(), free_at = NULL`,
    [w(wallet), v.model, v.memoryGb, v.count, v.gpu],
  );
}
export async function removeWait(sql: Sql, wallet: string, model: string, memoryGb: number): Promise<boolean> {
  return (await sql(`DELETE FROM waitlist WHERE wallet = $1 AND model = $2 AND memory_gb = $3 RETURNING model`, [w(wallet), model, memoryGb])).length > 0;
}
export async function myWaits(sql: Sql, wallet: string): Promise<Wait[]> {
  const r = await sql(
    `SELECT model, memory_gb, count, gpu_name, created_at, free_at FROM waitlist WHERE wallet = $1 AND created_at > now() - make_interval(days => $2) ORDER BY created_at DESC`,
    [w(wallet), WAIT_DAYS],
  );
  return r.map((x) => ({ model: x.model, memoryGb: Number(x.memory_gb), count: Number(x.count), gpu: x.gpu_name, createdAt: new Date(x.created_at).toISOString(), freeAt: x.free_at ? new Date(x.free_at).toISOString() : null }));
}

// The offer a wait is for: the same card and memory size.
const match = (offers: GpuOffer[], model: string, gb: number) => offers.find((o) => o.model === model && o.memoryGb === gb);

// Run by the sweep with the current offers. Returns how many waits were told.
export async function runWaitlist(sql: Sql, offers: GpuOffer[]): Promise<number> {
  await sql(`DELETE FROM waitlist WHERE created_at < now() - make_interval(days => $1) OR free_at < now() - interval '2 days'`, [WAIT_DAYS]);
  const rows = await sql(`SELECT wallet, model, memory_gb, count, gpu_name, created_at FROM waitlist WHERE free_at IS NULL`);
  let told = 0;
  for (const x of rows) {
    const o = match(offers, x.model, Number(x.memory_gb));
    if (!o || o.available < Number(x.count)) continue;
    // Marked first, so a slow Telegram call can never send it twice.
    const won = await sql(`UPDATE waitlist SET free_at = now() WHERE wallet = $1 AND model = $2 AND memory_gb = $3 AND free_at IS NULL RETURNING wallet`, [x.wallet, x.model, x.memory_gb]);
    if (!won.length) continue;
    told++;
    await tgSay(
      sql,
      x.wallet,
      `wait:${x.wallet}:${x.model}:${x.memory_gb}:${new Date(x.created_at).getTime()}`,
      `${o.name} (${o.memoryGb} GB) is free again. ${o.available} free right now at $${o.usdPerHour.toFixed(2)} an hour. They go fast.`,
      `/market?gpu=${o.model}&gb=${o.memoryGb}`,
    );
  }
  return told;
}
