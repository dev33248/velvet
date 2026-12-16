// Idle stop. A machine with idle_minutes set is checked on each sweep: the
// busiest GPU's use is read from inside the machine, and once it has stayed
// under IDLE_PCT for that many minutes, the machine stops. If the GPU can't be
// read, nothing is stopped: a machine is only ever stopped on a real reading.
import { gpuStats, type AkashState } from "./akash";
import { halt } from "./launch";
import type { Sql } from "./store";

export const IDLE_PCT = 5;
const PER_RUN = 6; // shell checks per sweep, so one sweep never runs long

export async function runIdle(sql: Sql, until: number): Promise<{ checked: number; stopped: number }> {
  const due = await sql(
    `SELECT * FROM machines WHERE status = 'running' AND idle_minutes IS NOT NULL AND akash IS NOT NULL
     ORDER BY gpu_checked_at NULLS FIRST LIMIT ${PER_RUN}`,
  );
  let checked = 0;
  let stopped = 0;
  for (const m of due) {
    if (Date.now() > until) break;
    const g = await gpuStats(m.akash as AkashState).catch(() => null);
    const use = g?.use ?? null;
    checked++;
    if (g) await sql(`UPDATE machines SET gpu_mem_used = $2, gpu_mem_total = $3, gpu_temp = $4 WHERE id = $1`, [m.id, g.memUsedMb, g.memTotalMb, g.tempC]);
    if (use === null) {
      await sql(`UPDATE machines SET gpu_checked_at = now(), gpu_use = NULL WHERE id = $1`, [m.id]);
      continue;
    }
    if (use >= IDLE_PCT) {
      await sql(`UPDATE machines SET gpu_checked_at = now(), gpu_use = $2, idle_since = NULL WHERE id = $1`, [m.id, use]);
      continue;
    }
    const [r] = await sql(`UPDATE machines SET gpu_checked_at = now(), gpu_use = $2, idle_since = coalesce(idle_since, now()) WHERE id = $1 RETURNING idle_since`, [m.id, use]);
    const idleFor = (Date.now() - new Date(r.idle_since).getTime()) / 60_000;
    if (idleFor >= Number(m.idle_minutes) && (await halt(sql, m.id, undefined, `Stopped after its GPU sat idle for ${m.idle_minutes} minutes.`))) stopped++;
  }
  return { checked, stopped };
}
