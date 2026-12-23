// Gift credit: move Velvet credit from one wallet to another, inside Velvet.
// Nothing touches the chain. Both sides land in the ledger as 'gift', and the
// move only happens if the sender still has the credit at that moment.
import { balance, toUsd, type Sql } from "./store";

export const GIFT_MIN_MICRO = 1_000_000; // $1
export const GIFTS_PER_DAY = 20;

const w = (a: string) => a.toLowerCase();
export const isWallet = (a: unknown): a is string => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a);
// A short note, plain text on one line.
export const cleanNote = (n: unknown) => (typeof n === "string" ? n.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) : "");

export async function sentToday(sql: Sql, from: string): Promise<number> {
  const r = await sql(`SELECT count(*)::int AS n FROM gifts WHERE from_wallet = $1 AND created_at > now() - interval '1 day'`, [w(from)]);
  return r[0]?.n ?? 0;
}

// Returns the new gift, or null when the sender doesn't have the credit.
export async function sendGift(sql: Sql, from: string, to: string, micro: number, note: string) {
  if (!Number.isSafeInteger(micro) || micro < GIFT_MIN_MICRO) throw new Error("gift too small");
  const r = await sql(
    `WITH src AS (
       UPDATE accounts SET balance_micro = balance_micro - $3 WHERE wallet = $1 AND balance_micro >= $3 RETURNING wallet
     ), g AS (
       INSERT INTO gifts (from_wallet, to_wallet, micro, note) SELECT $1, $2, $3, $4 FROM src RETURNING id, created_at
     ), lo AS (
       INSERT INTO ledger (wallet, delta_micro, kind, ref) SELECT $1, -$3, 'gift', 'out:' || id FROM g RETURNING 1
     ), li AS (
       INSERT INTO ledger (wallet, delta_micro, kind, ref) SELECT $2, $3, 'gift', 'in:' || id FROM g RETURNING 1
     ), up AS (
       INSERT INTO accounts (wallet, balance_micro) SELECT $2, $3 FROM g
       ON CONFLICT (wallet) DO UPDATE SET balance_micro = accounts.balance_micro + EXCLUDED.balance_micro RETURNING 1
     ) SELECT id, created_at, (SELECT count(*) FROM lo)::int AS lo, (SELECT count(*) FROM li)::int AS li, (SELECT count(*) FROM up)::int AS up FROM g`,
    [w(from), w(to), micro, note || null],
  );
  if (!r.length) return null;
  return { id: String(r[0].id), at: new Date(r[0].created_at).toISOString(), balanceUsd: toUsd(await balance(sql, from)) };
}

export async function giftsFor(sql: Sql, wallet: string) {
  const rows = await sql(
    `SELECT id, from_wallet, to_wallet, micro, note, created_at FROM gifts WHERE from_wallet = $1 OR to_wallet = $1 ORDER BY created_at DESC LIMIT 20`,
    [w(wallet)],
  );
  return rows.map((g) => ({
    id: String(g.id),
    sent: g.from_wallet === w(wallet),
    other: g.from_wallet === w(wallet) ? String(g.to_wallet) : String(g.from_wallet),
    usd: toUsd(Number(g.micro)),
    note: g.note ? String(g.note) : null,
    at: new Date(g.created_at).toISOString(),
  }));
}
