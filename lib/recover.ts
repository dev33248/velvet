// Auto-recovery and workspace autosave, run by the sweep.
import type { AkashState } from "./akash";
import { startAs } from "./startAs";
import type { Row, Sql } from "./store";
import { tgSay } from "./telegram";
import { saveWorkspace, type Workspace } from "./workspaces";

export const MAX_RECOVERIES = 2;
export const AUTOSAVE_MINUTES = 30;

// The order to start again: the same setup, with only what was left of its limit.
export function recoveryOrder(m: { order_spec: Record<string, unknown>; cap_seconds: number | null; started_at: string | Date | null; spent_usd?: number }, now = Date.now()): Record<string, unknown> | null {
  const spec: Record<string, unknown> = { ...m.order_spec, autoRecover: true };
  const ran = m.started_at ? (now - new Date(m.started_at).getTime()) / 1000 : 0;
  if (m.cap_seconds != null) {
    const left = Number(m.cap_seconds) - ran;
    if (left < 300) return null; // under 5 minutes left: not worth a new machine
    return { ...spec, capMinutes: Math.ceil(left / 60), capUsd: null };
  }
  if (typeof spec.capUsd === "number") {
    const left = (spec.capUsd as number) - (m.spent_usd ?? 0);
    if (left < 0.25) return null;
    return { ...spec, capUsd: Math.round(left * 100) / 100, capMinutes: null };
  }
  return spec;
}

// Called right after the sweep stops a machine whose provider ended it.
export async function recover(sql: Sql, m: Row): Promise<boolean> {
  if (!m.auto_recover || !m.order_spec || Number(m.recover_count ?? 0) >= MAX_RECOVERIES) return false;
  const [spent] = await sql(`SELECT coalesce(-sum(delta_micro), 0)::bigint AS micro FROM ledger WHERE machine_id = $1 AND kind = 'usage'`, [m.id]).catch(() => [{ micro: 0 }]);
  const order = recoveryOrder({ order_spec: m.order_spec, cap_seconds: m.cap_seconds, started_at: m.started_at, spent_usd: Number(spent?.micro ?? 0) / 1e6 });
  if (!order) return false;
  const got = await startAs(m.wallet, order);
  const gpu = `${Number(m.gpu_count) > 1 ? `${m.gpu_count} x ` : ""}${m.gpu_name}`;
  if (got.ok && got.id) {
    await sql(`UPDATE machines SET recover_count = $2, recovered_from = $3 WHERE id = $1`, [got.id, Number(m.recover_count ?? 0) + 1, m.id]);
    await sql(`UPDATE machines SET note = $2 WHERE id = $1`, [m.id, "The provider went down. We started a replacement on another provider."]);
    await tgSay(sql, m.wallet, `recover:${m.id}`, `The provider running your ${gpu} went down. We started a replacement on another provider${m.workspace_id ? " and your workspace comes back from its last save" : ""}.`);
    return true;
  }
  await tgSay(sql, m.wallet, `recover:${m.id}`, `The provider running your ${gpu} went down, and a replacement couldn't start: ${got.error}`);
  return false;
}

// Saves workspaces on long-running machines every half hour, so a machine that
// dies without warning loses at most that much. A few per sweep.
export async function autosaveWorkspaces(sql: Sql, until: number): Promise<number> {
  if (process.env.LAUNCH_MODE !== "live") return 0;
  const rows = await sql(
    `SELECT m.id, m.akash, w.id AS ws_id, w.name, w.folder, w.url, w.saved_at, w.created_at FROM machines m JOIN workspaces w ON w.id = m.workspace_id
     WHERE m.status = 'running' AND m.workspace_state = 'done' AND m.started_at < now() - make_interval(mins => $1)
       AND (w.saved_at IS NULL OR w.saved_at < now() - make_interval(mins => $1)) ORDER BY w.saved_at NULLS FIRST LIMIT 2`,
    [AUTOSAVE_MINUTES],
  );
  let n = 0;
  for (const r of rows) {
    if (Date.now() > until - 55_000) break;
    const ws: Workspace = { id: r.ws_id, name: r.name, folder: r.folder, url: r.url, savedAt: null, createdAt: "" };
    if (await saveWorkspace(sql, { id: r.id, akash: r.akash as AkashState }, ws).then(() => true).catch(() => false)) n++;
  }
  return n;
}
