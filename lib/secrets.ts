// Private secrets: API keys and tokens a wallet stores once and loads into
// machines as environment variables. Values are encrypted at rest with a key
// only the server holds, are never sent back to the browser, and reach a
// machine only inside the manifest that goes straight to its provider.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { Sql } from "./store";

export const MAX_SECRETS = 20;
export const MAX_SECRET_BYTES = 8192;
export const NAME_RE = /^[A-Z_][A-Z0-9_]{0,63}$/;
// Names the setups set themselves, so a secret can't break or hijack a machine.
const RESERVED = /^(JUPYTER_TOKEN|PASSWORD|CUSTOM_USER|SSH_KEY|HF_MODEL|PATH|HOME|LD_LIBRARY_PATH|NVIDIA_.*|CUDA_.*|OLLAMA_.*|AKASH_.*)$/;
export const nameProblem = (n: string): string | null =>
  !NAME_RE.test(n) ? "Use capital letters, digits and underscores, like HF_TOKEN." : RESERVED.test(n) ? `${n} is set by Velvet itself. Pick another name.` : null;

function key(): Buffer {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET is not set.");
  return createHash("sha256").update(`velvet-secrets:${s}`).digest();
}
export function seal(data: unknown): string {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key(), iv);
  const ct = Buffer.concat([c.update(JSON.stringify(data), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString("base64");
}
export function unseal<T>(box: string): T {
  const b = Buffer.from(box, "base64"), d = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8")) as T;
}

const w = (x: string) => x.toLowerCase();
export type SecretInfo = { name: string; updatedAt: string; length: number };

export async function listSecrets(sql: Sql, wallet: string): Promise<SecretInfo[]> {
  return (await sql(`SELECT name, updated_at, length FROM secrets WHERE wallet = $1 ORDER BY name`, [w(wallet)])).map((x) => ({ name: x.name, updatedAt: new Date(x.updated_at).toISOString(), length: Number(x.length) }));
}
export async function setSecret(sql: Sql, wallet: string, name: string, value: string) {
  await sql(
    `INSERT INTO secrets (wallet, name, value_sealed, length) VALUES ($1, $2, $3, $4)
     ON CONFLICT (wallet, name) DO UPDATE SET value_sealed = $3, length = $4, updated_at = now()`,
    [w(wallet), name, seal(value), value.length],
  );
}
export async function deleteSecret(sql: Sql, wallet: string, name: string): Promise<boolean> {
  return (await sql(`DELETE FROM secrets WHERE wallet = $1 AND name = $2 RETURNING name`, [w(wallet), name])).length > 0;
}
// The named secrets as NAME=value pairs, or the first name that doesn't exist.
export async function loadSecrets(sql: Sql, wallet: string, names: string[]): Promise<{ env: Record<string, string> } | { missing: string }> {
  if (!names.length) return { env: {} };
  const rows = await sql(`SELECT name, value_sealed FROM secrets WHERE wallet = $1 AND name = ANY($2::text[])`, [w(wallet), names]);
  const env: Record<string, string> = {};
  for (const r of rows) env[r.name] = unseal<string>(r.value_sealed);
  const missing = names.find((n) => !(n in env));
  return missing ? { missing } : { env };
}
