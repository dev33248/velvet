// Allowances: keys a wallet owner hands to an AI agent. The agent rents GPUs
// on the owner's credit, but only up to the budget, rate, cards and dates the
// owner set. Every machine an agent starts carries a stop time that fits what
// is left, so a key can never spend more than it was given, even if nobody is
// watching. Revoking a key stops its machines at once.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { sessionWallet } from "./server";
import { toUsd, type Row, type Sql } from "./store";

export type Per = "once" | "day" | "week";
export const PERS: Per[] = ["once", "day", "week"];
const PREFIX = "vk_";
const hash = (s: string) => createHash("sha256").update(s).digest("hex");

export const isKeyToken = (t: string) => t.startsWith(PREFIX);

// The token is shown once, when the key is made. Only its hash is kept.
export function newSecret(): { secret: string; tokenHash: string } {
  const secret = randomBytes(24).toString("hex");
  return { secret, tokenHash: hash(secret) };
}
export const tokenFor = (id: string, secret: string) => `${PREFIX}${id.replace(/-/g, "")}_${secret}`;

// The key behind a token, if it's real and still live.
export async function findKey(sql: Sql, token: string): Promise<Row | null> {
  const m = /^vk_([0-9a-f]{32})_([0-9a-f]{48})$/.exec(token);
  if (!m) return null;
  const id = m[1].replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
  const r = await sql(`SELECT * FROM allowances WHERE id = $1`, [id]);
  const a = r[0];
  if (!a) return null;
  const want = Buffer.from(a.token_hash, "hex"), got = Buffer.from(hash(m[2]), "hex");
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  if (a.revoked_at || (a.expires_at && new Date(a.expires_at) <= new Date())) return null;
  return a;
}

// Who is calling: the wallet, plus the key when an agent signed in with one.
// A teammate signed in with their own wallet who picked a team (the
// x-velvet-team header) acts as that team's owner, within the budget they were given.
export async function caller(req: Request, sql: () => Promise<Sql>): Promise<{ wallet: string; key: Row | null; member?: string } | null> {
  const wallet = sessionWallet(req);
  const team = req.headers.get("x-velvet-team");
  if (wallet && team && /^[0-9a-f-]{36}$/.test(team)) {
    const r = await (await sql())(`SELECT * FROM allowances WHERE id = $1 AND member_wallet = $2 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > now())`, [team, wallet.toLowerCase()]);
    if (r[0]) return { wallet: String(r[0].wallet), key: r[0], member: wallet };
    return null;
  }
  if (wallet) return { wallet, key: null };
  const bearer = /^Bearer\s+(vk_\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!bearer) return null;
  const key = await findKey(await sql(), bearer);
  return key ? { wallet: key.wallet, key } : null;
}

// When the current period started. A one-off budget never resets.
export function periodStart(per: Per, now = new Date()): Date | null {
  if (per === "once") return null;
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  if (per === "week") d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); // back to Monday
  return d;
}
export function nextReset(per: Per, now = new Date()): Date | null {
  const s = periodStart(per, now);
  if (!s) return null;
  s.setUTCDate(s.getUTCDate() + (per === "week" ? 7 : 1));
  return s;
}

// What a key has spent this period, what its running machines may still spend
// before they stop themselves, and how fast it's spending right now.
export async function usage(sql: Sql, a: Row) {
  const since = periodStart(a.per as Per);
  const [spent] = await sql(
    `SELECT coalesce(-sum(l.delta_micro), 0)::bigint AS micro FROM ledger l JOIN machines m ON m.id = l.machine_id
     WHERE m.allowance_id = $1 AND l.kind = 'usage' AND ($2::timestamptz IS NULL OR l.created_at >= $2::timestamptz)`,
    [a.id, since?.toISOString() ?? null],
  );
  const live = await sql(`SELECT * FROM machines WHERE allowance_id = $1 AND status IN ('starting','running')`, [a.id]);
  let held = 0;
  let rate = 0;
  for (const m of live) {
    rate += Number(m.rate_micro_per_hour);
    const cap = Number(m.cap_seconds ?? 0);
    const used = m.started_at && m.billed_until ? (new Date(m.billed_until).getTime() - new Date(m.started_at).getTime()) / 1000 : 0;
    held += Math.ceil((Number(m.rate_micro_per_hour) * Math.max(0, cap - used)) / 3600);
  }
  const spentMicro = Number(spent.micro);
  return { spentMicro, heldMicro: held, rateMicro: rate, live: live.length, leftMicro: Math.max(0, Number(a.budget_micro) - spentMicro - held) };
}

export type Usage = Awaited<ReturnType<typeof usage>>;

export function keyView(a: Row, u: Usage) {
  const per = a.per as Per;
  return {
    id: a.id as string,
    name: a.name as string,
    budgetUsd: toUsd(a.budget_micro),
    per,
    spentUsd: toUsd(u.spentMicro),
    // Set aside for machines that are running now, until they stop themselves.
    heldUsd: toUsd(u.heldMicro),
    leftUsd: toUsd(u.leftMicro),
    resetsAt: nextReset(per)?.toISOString() ?? null,
    maxUsdPerHour: a.max_rate_micro == null ? null : toUsd(a.max_rate_micro),
    maxMinutes: (a.max_minutes as number | null) ?? null,
    models: (a.models as string[] | null) ?? null,
    expiresAt: a.expires_at ? new Date(a.expires_at).toISOString() : null,
    revoked: !!a.revoked_at,
    expired: !!a.expires_at && new Date(a.expires_at) <= new Date(),
    running: u.live,
    lastUsedAt: a.last_used_at ? new Date(a.last_used_at).toISOString() : null,
    member: (a.member_wallet as string | null) ?? null, // set when this is a teammate's wallet, not an agent key
    createdAt: new Date(a.created_at).toISOString(),
  };
}

// The longest a new machine at this rate may run under this key, in seconds,
// and why that's the limit. Folds in the budget left, the per-machine time
// limit and the key's expiry.
export function keyRoom(a: Row, u: Usage, rateMicro: number): { seconds: number; why: string } {
  const opts: { seconds: number; why: string }[] = [{ seconds: Math.floor((u.leftMicro / rateMicro) * 3600), why: "when this key's budget runs out" }];
  if (a.max_minutes) opts.push({ seconds: Number(a.max_minutes) * 60, why: `after ${a.max_minutes} minutes, this key's limit per machine` });
  if (a.expires_at) opts.push({ seconds: Math.floor((new Date(a.expires_at).getTime() - Date.now()) / 1000), why: "when this key expires" });
  return opts.sort((x, y) => x.seconds - y.seconds)[0];
}

export async function touch(sql: Sql, id: string) {
  await sql(`UPDATE allowances SET last_used_at = now() WHERE id = $1`, [id]);
}
