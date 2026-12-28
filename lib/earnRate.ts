// The public Robinhood Chain RPC keeps only recent state, so a vault's share price
// from 7 days ago can't be read back. Instead we write the share price down about
// once an hour, and work the yearly rate out from our own notes.
import type { Sql } from "./store";
import { yearlyRate } from "./earn";

export const MIN_HOURS = 2; // shortest stretch we'll turn into a yearly rate
const KEEP_DAYS = 7;

export async function noteSharePrice(sql: Sql, tier: number, assets: bigint): Promise<void> {
  await sql(
    `INSERT INTO earn_snaps (tier, assets) SELECT $1, $2 WHERE NOT EXISTS (SELECT 1 FROM earn_snaps WHERE tier = $1 AND at > now() - interval '50 minutes')`,
    [tier, assets.toString()],
  );
}

// The yearly rate from the oldest note in the last week to the share price now.
export async function rateFromNotes(sql: Sql, tier: number, now: bigint): Promise<{ ratePct: number; days: number } | null> {
  const r = await sql(
    `SELECT assets::text AS assets, extract(epoch FROM now() - at) AS secs FROM earn_snaps WHERE tier = $1 AND at > now() - interval '${KEEP_DAYS} days' ORDER BY at ASC LIMIT 1`,
    [tier],
  );
  if (!r.length) return null;
  const secs = Number(r[0].secs);
  if (secs < MIN_HOURS * 3600) return null;
  const days = secs / 86400, rate = yearlyRate(BigInt(String(r[0].assets)), now, days);
  return rate == null ? null : { ratePct: rate, days };
}
