// Save outputs. Before a machine stops, its owner can pack a folder into one
// .tar.gz and keep it for 7 days. Velvet hands the machine a one-time upload
// link for exactly one file, and the machine uploads straight to storage, so
// the files never pass through Velvet's servers. Storage is Vercel Blob; the
// feature is off until BLOB_READ_WRITE_TOKEN is set.
import { issueSignedToken, presignUrl } from "@vercel/blob";
import { leaseExec, type AkashState } from "./akash";
import type { Sql } from "./store";

export const KEEP_DAYS = 7;
export const MAX_SAVE_BYTES = 500 * 1024 * 1024;
export const savesReady = () => !!process.env.BLOB_READ_WRITE_TOKEN;
const access = (): "public" | "private" => (process.env.BLOB_ACCESS === "private" ? "private" : "public");

// Where each setup keeps the work worth saving.
export const SAVE_FOLDER: Record<string, string> = {
  jupyter: "/home/jovyan",
  "image-gen": "/root/ComfyUI/output",
  desktop: "/config/Desktop",
  chat: "/app/backend/data",
  model: "/app/backend/data",
  "ubuntu-ssh": "/root",
  custom: "/",
};
export const FOLDER_RE = /^\/[\w./ -]{0,200}$/;

// Runs inside the machine: pack the folder and PUT it to the one-time link.
// The folder, link, access and days to keep arrive as $1 $2 $3 $4, never as
// part of the script. curl if the machine has it, Python if not.
const SCRIPT = [
  'cd "$1" 2>/dev/null || { echo NOFOLDER; exit 3; }',
  'TTL=""; [ -n "$4" ] && TTL="$4"',
  'if command -v curl > /dev/null 2>&1; then',
  '  tar czf - . 2>/dev/null | curl -sS -X PUT -H "x-api-version: 13" -H "x-content-type: application/gzip" -H "x-vercel-blob-access: $3" ${TTL:+-H "x-ttl-days: $TTL"} --data-binary @- "$2"',
  'else',
  '  tar czf - . 2>/dev/null | python3 -c \'import sys,urllib.request as u; d=sys.stdin.buffer.read(); h={"x-api-version":"13","x-content-type":"application/gzip","x-vercel-blob-access":sys.argv[2]}; sys.argv[3] and h.update({"x-ttl-days":sys.argv[3]}); r=u.Request(sys.argv[1],data=d,method="PUT",headers=h); print(u.urlopen(r).read().decode())\' "$2" "$3" "$4"',
  'fi',
].join("\n");

// Packs a folder on a running machine and uploads it to `pathname`. Returns the stored file's address.
export async function uploadFolder(akash: AkashState, folder: string, pathname: string, keepDays: number | null, maxBytes: number): Promise<string> {
  if (!savesReady()) throw new SaveError("Saving files isn't switched on yet.");
  if (!FOLDER_RE.test(folder) || folder.includes("..")) throw new SaveError("That folder doesn't look right. Use a full path like /home/jovyan/work.");
  const validUntil = Date.now() + 20 * 60_000;
  const issued = await issueSignedToken({ pathname, operations: ["put"], validUntil });
  const { presignedUrl } = await presignUrl(issued, { operation: "put", pathname, access: access(), validUntil, maximumSizeInBytes: maxBytes, allowOverwrite: false, addRandomSuffix: false });
  const r = await leaseExec(akash, ["sh", "-c", SCRIPT, "sh", folder, presignedUrl, access(), keepDays == null ? "" : String(keepDays)], 50_000);
  if (r.out.includes("NOFOLDER")) throw new SaveError(`There's no folder at ${folder} on this machine.`);
  if (r.code === null) throw new SaveError(`The upload didn't finish in time. Try a smaller folder, under ${Math.round(maxBytes / 1048576)} MB.`);
  let url = "";
  try {
    const j = JSON.parse(r.out.trim().split("\n").pop() ?? "{}");
    url = j.downloadUrl ?? j.url ?? "";
  } catch {}
  if (!url) throw new SaveError(/too large|size/i.test(r.out + r.err) ? `That folder is over ${Math.round(maxBytes / 1048576)} MB packed. Pick a smaller one.` : "The upload didn't go through. Try again.");
  return url;
}

export class SaveError extends Error {}

export async function saveFolder(sql: Sql, m: { id: string; wallet: string; akash: AkashState }, folder: string): Promise<{ url: string; folder: string }> {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const url = await uploadFolder(m.akash, folder, `outputs/${m.id}/${stamp}.tar.gz`, KEEP_DAYS, MAX_SAVE_BYTES);
  await sql(`INSERT INTO saves (machine_id, wallet, url, folder) VALUES ($1, $2, $3, $4)`, [m.id, m.wallet, url, folder]);
  return { url, folder };
}
