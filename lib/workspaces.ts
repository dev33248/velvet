// Workspaces: a wallet's files, models and settings kept between machines and
// providers. A workspace is one packed folder in storage. It is copied into a
// new machine once that machine is up, and packed again when the machine stops,
// so work carries over from one GPU to the next, whoever runs it.
import { del } from "@vercel/blob";
import { leaseExec, type AkashState } from "./akash";
import { SAVE_FOLDER, uploadFolder } from "./saves";
import type { Sql } from "./store";

export const MAX_WORKSPACES = 5;
export const WORKSPACE_BYTES = 2 * 1024 * 1024 * 1024; // per workspace while storage is free
export const WS_NAME_RE = /^[\w .-]{1,40}$/;
const w = (x: string) => x.toLowerCase();

export type Workspace = { id: string; name: string; folder: string; url: string | null; savedAt: string | null; createdAt: string };
const row = (x: Record<string, any>): Workspace => ({ id: x.id, name: x.name, folder: x.folder, url: x.url ?? null, savedAt: x.saved_at ? new Date(x.saved_at).toISOString() : null, createdAt: new Date(x.created_at).toISOString() });

export async function myWorkspaces(sql: Sql, wallet: string): Promise<Workspace[]> {
  return (await sql(`SELECT * FROM workspaces WHERE wallet = $1 ORDER BY name`, [w(wallet)])).map(row);
}
export async function workspaceByName(sql: Sql, wallet: string, name: string): Promise<Workspace | null> {
  const [x] = await sql(`SELECT * FROM workspaces WHERE wallet = $1 AND lower(name) = lower($2)`, [w(wallet), name]);
  return x ? row(x) : null;
}
export async function makeWorkspace(sql: Sql, wallet: string, name: string, folder: string): Promise<Workspace> {
  const [x] = await sql(`INSERT INTO workspaces (wallet, name, folder) VALUES ($1, $2, $3) ON CONFLICT (wallet, lower(name)) DO UPDATE SET folder = workspaces.folder RETURNING *`, [w(wallet), name.trim(), folder]);
  return row(x);
}
export async function removeWorkspace(sql: Sql, wallet: string, id: string): Promise<boolean> {
  const [x] = await sql(`DELETE FROM workspaces WHERE id = $1 AND wallet = $2 RETURNING url`, [id, w(wallet)]);
  if (!x) return false;
  if (x.url) await del(x.url).catch(() => {});
  await sql(`UPDATE machines SET workspace_id = NULL WHERE workspace_id = $1`, [id]);
  return true;
}

// Packs the workspace's folder on a running machine and makes it the latest copy.
export async function saveWorkspace(sql: Sql, m: { id: string; akash: AkashState }, ws: Workspace): Promise<Workspace> {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const url = await uploadFolder(m.akash, ws.folder, `workspaces/${ws.id}/${stamp}.tar.gz`, null, WORKSPACE_BYTES);
  const [x] = await sql(`UPDATE workspaces SET url = $2, saved_at = now() WHERE id = $1 RETURNING *`, [ws.id, url]);
  if (ws.url && ws.url !== url) await del(ws.url).catch(() => {});
  return row(x);
}

// Runs inside the new machine, in the background so a big workspace can take
// its time: fetch the packed folder and unpack it in place. The address and
// folder arrive as $1 $2. Progress goes to /tmp/velvet-workspace.log.
const RESTORE = [
  'mkdir -p "$2" && cd "$2" || exit 3',
  '( if command -v curl > /dev/null 2>&1; then curl -sSfL "$1"; else python3 -c \'import sys,urllib.request as u,shutil; shutil.copyfileobj(u.urlopen(sys.argv[1]), sys.stdout.buffer)\' "$1"; fi ) | tar xzf - && echo DONE > /tmp/velvet-workspace.log || echo FAILED > /tmp/velvet-workspace.log',
].join("\n");
export async function startRestore(akash: AkashState, url: string, folder: string): Promise<boolean> {
  const r = await leaseExec(akash, ["sh", "-c", `nohup sh -c '${RESTORE.replace(/'/g, `'"'"'`)}' sh "$0" "$1" > /dev/null 2>&1 &`, url, folder], 20_000);
  return r.code === 0;
}
export async function restoreDone(akash: AkashState): Promise<"done" | "failed" | "copying" | null> {
  const r = await leaseExec(akash, ["cat", "/tmp/velvet-workspace.log"], 10_000).catch(() => null);
  if (!r) return null;
  return r.out.includes("DONE") ? "done" : r.out.includes("FAILED") ? "failed" : "copying";
}

export const defaultFolder = (setup: string) => SAVE_FOLDER[setup] && SAVE_FOLDER[setup] !== "/" ? SAVE_FOLDER[setup] : "/root/workspace";
