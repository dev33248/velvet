// Balances, the ledger and machines. All money is whole micro-dollars
// (1 USD = 1,000,000) so nothing is lost to rounding.
export type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type Sql = (text: string, params?: unknown[]) => Promise<Row[]>;

export const MICRO = 1_000_000;
export const toMicro = (usd: number) => Math.round(usd * MICRO);
export const toUsd = (micro: number | string | bigint) => Number(micro) / MICRO;
const w = (wallet: string) => wallet.toLowerCase();

// One statement per entry so it also runs over drivers that take a single statement at a time.
export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS accounts (
     wallet text PRIMARY KEY,
     balance_micro bigint NOT NULL DEFAULT 0 CHECK (balance_micro >= 0),
     created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS machines (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
     wallet text NOT NULL,
     gpu_model text NOT NULL,
     gpu_name text NOT NULL,
     gpu_count int NOT NULL CHECK (gpu_count > 0),
     setup text NOT NULL,
     rate_micro_per_hour bigint NOT NULL CHECK (rate_micro_per_hour > 0),
     status text NOT NULL CHECK (status IN ('starting','running','stopped','failed')),
     started_at timestamptz,
     billed_until timestamptz,
     stopped_at timestamptz,
     akash_dseq text,
     url text,
     created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS machines_wallet ON machines (wallet, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS machines_live ON machines (status) WHERE status IN ('starting','running')`,
  `CREATE TABLE IF NOT EXISTS ledger (
     id bigserial PRIMARY KEY,
     wallet text NOT NULL,
     delta_micro bigint NOT NULL,
     kind text NOT NULL CHECK (kind IN ('topup','usage','adjust')),
     ref text,
     machine_id uuid,
     created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ledger_ref ON ledger (kind, ref) WHERE ref IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS ledger_wallet ON ledger (wallet, id DESC)`,
  // Real rentals: what Akash knows about the machine, how to get in, a short
  // note for the customer, and a short hold so two requests don't act at once.
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS akash jsonb`,
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS akash_closed boolean NOT NULL DEFAULT false`,
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS access text`,
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS note text`,
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS busy_until timestamptz`,
  `CREATE TABLE IF NOT EXISTS locks (name text PRIMARY KEY, until timestamptz NOT NULL)`,
  // A customer's own limit: the machine stops itself this many seconds after it starts.
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS cap_seconds int`,
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS cap_label text`,
  // A name the renter gives a machine, so several running at once are easy to tell apart.
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS label text`,
  // People who asked to be told when vRAM opens.
  // A link a customer can hand out for a running machine. It stops working when the machine stops.
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS share_code text`,
  `CREATE UNIQUE INDEX IF NOT EXISTS machines_share ON machines (share_code) WHERE share_code IS NOT NULL`,
  // Price alerts for agents: call this address once when a card drops to the price.
  `CREATE TABLE IF NOT EXISTS alerts (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(), wallet text NOT NULL, model text NOT NULL, memory_gb int,
     below_micro bigint NOT NULL CHECK (below_micro > 0), webhook text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
  // Small facts the whole site shares, like when the billing sweep last ran.
  `CREATE TABLE IF NOT EXISTS meta (key text PRIMARY KEY, value text NOT NULL, at timestamptz NOT NULL DEFAULT now())`,
  // One price per card per hour, so the marketplace can draw how a price has moved.
  `CREATE TABLE IF NOT EXISTS price_log (model text NOT NULL, memory_gb int NOT NULL, hour timestamptz NOT NULL, usd_micro bigint NOT NULL, PRIMARY KEY (model, memory_gb, hour))`,
  // Limit orders: rent this card for me as soon as its price is at or under my price.
  `CREATE TABLE IF NOT EXISTS orders (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(), wallet text NOT NULL, model text NOT NULL, memory_gb int,
     setup text NOT NULL, max_micro bigint NOT NULL CHECK (max_micro > 0), minutes int NOT NULL CHECK (minutes > 0),
     status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','filling','filled','cancelled','expired','failed')),
     tries int NOT NULL DEFAULT 0, machine_id uuid, filled_micro bigint, note text,
     expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), done_at timestamptz)`,
  `CREATE INDEX IF NOT EXISTS orders_open ON orders (created_at) WHERE status IN ('open','filling')`,
  `CREATE INDEX IF NOT EXISTS orders_wallet ON orders (wallet, created_at DESC)`,
  // Stock-token payments that arrived when the price couldn't be trusted
  // (oracle paused for a corporate action, or no recent price). Credited by hand.
  `CREATE TABLE IF NOT EXISTS held_payments (
     ref text PRIMARY KEY, wallet text NOT NULL, token text NOT NULL, raw text NOT NULL,
     reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), resolved_at timestamptz)`,
  // Allowances: keys a wallet hands to an agent. Each key can only spend what
  // its owner allowed, on the cards they allowed, until it expires or is revoked.
  `CREATE TABLE IF NOT EXISTS allowances (
     id uuid PRIMARY KEY DEFAULT gen_random_uuid(), wallet text NOT NULL, name text NOT NULL, token_hash text NOT NULL,
     budget_micro bigint NOT NULL CHECK (budget_micro > 0), per text NOT NULL DEFAULT 'once' CHECK (per IN ('once','day','week')),
     max_rate_micro bigint, max_minutes int, models text[], expires_at timestamptz, revoked_at timestamptz,
     last_used_at timestamptz, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS allowances_wallet ON allowances (wallet, created_at DESC)`,
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS allowance_id uuid`,
  `CREATE INDEX IF NOT EXISTS machines_allowance ON machines (allowance_id) WHERE allowance_id IS NOT NULL`,
  // Team wallets: an allowance given to another wallet instead of an agent key.
  `ALTER TABLE allowances ADD COLUMN IF NOT EXISTS member_wallet text`,
  `CREATE INDEX IF NOT EXISTS allowances_member ON allowances (member_wallet) WHERE member_wallet IS NOT NULL`,
  // Idle stop: when the GPU has sat under 5% use for idle_minutes, the machine stops.
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS idle_minutes int`,
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS idle_since timestamptz`,
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS gpu_use int`,
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS gpu_checked_at timestamptz`,
  // How far a chat machine's model download has got.
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS model_ready boolean`,
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS model_bytes bigint`,
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS model_checked_at timestamptz`,
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS gpu_mem_used int`,
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS gpu_mem_total int`,
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS gpu_temp int`,
  // Folders saved from a machine before it stopped. Storage deletes them after 7 days.
  `CREATE TABLE IF NOT EXISTS saves (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), machine_id uuid NOT NULL, wallet text NOT NULL, url text NOT NULL, folder text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS saves_machine ON saves (machine_id, created_at DESC)`,
  // Early access to abliterated models: who asked, and what an admin decided.
  `CREATE TABLE IF NOT EXISTS early_access (wallet text PRIMARY KEY, contact text NOT NULL, reason text NOT NULL,
     status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','approved','declined')), created_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz)`,
  // Why a start failed, in the system's own words, for fixing it. Never shown to customers.
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS fail_detail text`,
  // Providers that ran a setup recently, so the next order for it can go to one
  // that probably still has the image downloaded.
  `CREATE TABLE IF NOT EXISTS warm (provider text NOT NULL, setup text NOT NULL, at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (provider, setup))`,
  // Providers that can't run models on the GPU, so model orders skip them.
  `CREATE TABLE IF NOT EXISTS avoid (provider text PRIMARY KEY, reason text NOT NULL, at timestamptz NOT NULL DEFAULT now())`,
  // The order a machine was started with, so it can be rented again in one tap.
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS order_spec jsonb`,
  // Started at the $VVET holder price.
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS holder boolean NOT NULL DEFAULT false`,
  // When a share link stops working. Null means when the machine stops.
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS share_until timestamptz`,
  // Whether the share page also shows the machine's sign-in line.
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS share_access boolean NOT NULL DEFAULT false`,
  // Telegram alerts: which chat each wallet connected, one-time link codes, and alerts already sent.
  // Wallets waiting for a sold-out GPU to come back. free_at is when they were told.
  `CREATE TABLE IF NOT EXISTS waitlist (wallet text NOT NULL, model text NOT NULL, memory_gb int NOT NULL, count int NOT NULL DEFAULT 1, gpu_name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), free_at timestamptz, PRIMARY KEY (wallet, model, memory_gb))`,
  // Scheduled rentals: an order to start on set days at a set local time, for a set length.
  `CREATE TABLE IF NOT EXISTS schedules (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), wallet text NOT NULL, gpu_name text NOT NULL, spec jsonb NOT NULL, days int[] NOT NULL, start_minute int NOT NULL, tz text NOT NULL, run_minutes int NOT NULL, paused boolean NOT NULL DEFAULT false, last_run_at timestamptz, last_note text, created_at timestamptz NOT NULL DEFAULT now())`,
  // Private secrets, sealed with a server-held key. length is kept only to show a hint.
  `CREATE TABLE IF NOT EXISTS secrets (wallet text NOT NULL, name text NOT NULL, value_sealed text NOT NULL, length int NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (wallet, name))`,
  // Workspaces: a wallet's packed folder kept between machines. url is the latest copy.
  `CREATE TABLE IF NOT EXISTS workspaces (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), wallet text NOT NULL, name text NOT NULL, folder text NOT NULL, url text, saved_at timestamptz, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE UNIQUE INDEX IF NOT EXISTS workspaces_name ON workspaces (wallet, lower(name))`,
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS workspace_id uuid`,
  // copying, done or failed: whether the workspace has been copied into the machine.
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS workspace_state text`,
  // Auto-recovery: start the same order elsewhere if the provider drops the machine.
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS auto_recover boolean NOT NULL DEFAULT false`,
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS recover_count int NOT NULL DEFAULT 0`,
  `ALTER TABLE machines ADD COLUMN IF NOT EXISTS recovered_from uuid`,
  `CREATE TABLE IF NOT EXISTS tg_chats (wallet text PRIMARY KEY, chat_id bigint NOT NULL, name text, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS tg_codes (code text PRIMARY KEY, wallet text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS tg_sent (key text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS notify (contact text PRIMARY KEY, kind text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())`,
  // Gift credit: one wallet sends Velvet credit to another. Both sides are in the ledger as 'gift'.
  `CREATE TABLE IF NOT EXISTS gifts (id bigserial PRIMARY KEY, from_wallet text NOT NULL, to_wallet text NOT NULL, micro bigint NOT NULL CHECK (micro > 0), note text, created_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS gifts_from ON gifts (from_wallet, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS gifts_to ON gifts (to_wallet, created_at DESC)`,
  // vEarn: a vault's share price written down about once an hour, to work out its rate
  `CREATE TABLE IF NOT EXISTS earn_snaps (id bigserial PRIMARY KEY, tier int NOT NULL, assets numeric NOT NULL, at timestamptz NOT NULL DEFAULT now())`,
  `CREATE INDEX IF NOT EXISTS earn_snaps_tier ON earn_snaps (tier, at)`,
  `DO $$ BEGIN
     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'ledger'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%gift%') THEN
       ALTER TABLE ledger DROP CONSTRAINT IF EXISTS ledger_kind_check;
       ALTER TABLE ledger ADD CONSTRAINT ledger_kind_check CHECK (kind IN ('topup','usage','adjust','gift'));
     END IF;
   END $$`,
];

export async function migrate(sql: Sql) {
  for (const s of SCHEMA) await sql(s);
}

export async function balance(sql: Sql, wallet: string): Promise<number> {
  const r = await sql(`SELECT balance_micro FROM accounts WHERE wallet = $1`, [w(wallet)]);
  return r.length ? Number(r[0].balance_micro) : 0;
}

// Adds credit once per reference. Sending the same payment twice changes nothing.
export async function credit(sql: Sql, wallet: string, micro: number, kind: "topup" | "adjust", ref: string) {
  if (!Number.isSafeInteger(micro) || micro <= 0) throw new Error("credit must be a positive whole number of micro-dollars");
  const r = await sql(
    `WITH ins AS (
       INSERT INTO ledger (wallet, delta_micro, kind, ref) VALUES ($1, $2, $3, $4)
       ON CONFLICT (kind, ref) WHERE ref IS NOT NULL DO NOTHING RETURNING delta_micro
     ), up AS (
       INSERT INTO accounts (wallet, balance_micro) SELECT $1, delta_micro FROM ins
       ON CONFLICT (wallet) DO UPDATE SET balance_micro = accounts.balance_micro + EXCLUDED.balance_micro
       RETURNING balance_micro
     ) SELECT (SELECT count(*) FROM ins)::int AS applied`,
    [w(wallet), micro, kind, ref],
  );
  return { applied: r[0].applied === 1, balance: await balance(sql, wallet) };
}

export interface NewMachine {
  wallet: string;
  gpuModel: string;
  gpuName: string;
  count: number;
  setup: string;
  rateMicroPerHour: number;
  capSeconds?: number | null;
  capLabel?: string | null;
  allowanceId?: string | null;
  idleMinutes?: number | null;
  orderSpec?: Record<string, unknown> | null;
  holder?: boolean;
}

export async function createMachine(sql: Sql, m: NewMachine): Promise<Row> {
  const r = await sql(
    `INSERT INTO machines (wallet, gpu_model, gpu_name, gpu_count, setup, rate_micro_per_hour, status, cap_seconds, cap_label, allowance_id, idle_minutes, order_spec, holder)
     VALUES ($1, $2, $3, $4, $5, $6, 'starting', $7, $8, $9, $10, $11::jsonb, $12) RETURNING *`,
    [w(m.wallet), m.gpuModel, m.gpuName, m.count, m.setup, m.rateMicroPerHour, m.capSeconds ?? null, m.capLabel ?? null, m.allowanceId ?? null, m.idleMinutes ?? null, m.orderSpec ? JSON.stringify(m.orderSpec) : null, !!m.holder],
  );
  return r[0];
}

// The clock starts here, when the machine is actually up.
export async function markRunning(sql: Sql, id: string, now: Date, url: string | null = null, dseq: string | null = null, access: string | null = null) {
  const r = await sql(
    `UPDATE machines SET status = 'running', started_at = $2, billed_until = $2, url = $3, akash_dseq = $4, access = $5, note = NULL
     WHERE id = $1 AND status = 'starting' RETURNING *`,
    [id, now.toISOString(), url, dseq, access],
  );
  return r[0] ?? null;
}

export async function markFailed(sql: Sql, id: string, now: Date, note: string | null = null) {
  await sql(`UPDATE machines SET status = 'failed', stopped_at = $2, note = $3 WHERE id = $1 AND status = 'starting'`, [id, now.toISOString(), note]);
}

// Saves what Akash knows about a machine, and optionally a note for the customer.
export async function setAkash(sql: Sql, id: string, akash: unknown, note?: string) {
  await sql(`UPDATE machines SET akash = $2::jsonb, akash_dseq = $3, note = coalesce($4, note) WHERE id = $1`, [
    id,
    JSON.stringify(akash),
    (akash as { dseq?: string })?.dseq ?? null,
    note ?? null,
  ]);
}

export async function setNote(sql: Sql, id: string, note: string) {
  await sql(`UPDATE machines SET note = $2 WHERE id = $1`, [id, note]);
}

export async function markClosed(sql: Sql, id: string) {
  await sql(`UPDATE machines SET akash_closed = true WHERE id = $1`, [id]);
}

// Takes a short hold on one machine. Returns the row, or null when another
// request already holds it.
export async function claim(sql: Sql, id: string, now: Date, seconds: number): Promise<Row | null> {
  const r = await sql(
    `UPDATE machines SET busy_until = $3 WHERE id = $1 AND (busy_until IS NULL OR busy_until < $2) RETURNING *`,
    [id, now.toISOString(), new Date(now.getTime() + seconds * 1000).toISOString()],
  );
  return r[0] ?? null;
}

export async function release(sql: Sql, id: string) {
  await sql(`UPDATE machines SET busy_until = NULL WHERE id = $1`, [id]);
}

// A named lock shared by every server instance. It expires by itself, so a
// crashed request can't hold it forever.
export async function lock(sql: Sql, name: string, now: Date, seconds: number): Promise<boolean> {
  const r = await sql(
    `INSERT INTO locks (name, until) VALUES ($1, $3)
     ON CONFLICT (name) DO UPDATE SET until = $3 WHERE locks.until < $2 RETURNING name`,
    [name, now.toISOString(), new Date(now.getTime() + seconds * 1000).toISOString()],
  );
  return r.length === 1;
}

export async function unlock(sql: Sql, name: string) {
  await sql(`UPDATE locks SET until = to_timestamp(0) WHERE name = $1`, [name]);
}

export async function machine(sql: Sql, id: string, wallet?: string): Promise<Row | null> {
  const r = wallet ? await sql(`SELECT * FROM machines WHERE id = $1 AND wallet = $2`, [id, w(wallet)]) : await sql(`SELECT * FROM machines WHERE id = $1`, [id]);
  return r[0] ?? null;
}

export async function startingMachines(sql: Sql): Promise<Row[]> {
  return sql(`SELECT * FROM machines WHERE status = 'starting' ORDER BY created_at`);
}

// Machines that are over on our side but may still be rented on Akash.
export async function unclosedMachines(sql: Sql): Promise<Row[]> {
  return sql(`SELECT * FROM machines WHERE status IN ('stopped','failed') AND akash_dseq IS NOT NULL AND NOT akash_closed ORDER BY created_at LIMIT 20`);
}

// Charges a running machine for the seconds since it was last charged.
// Safe to call as often as you like, and from two places at once: each
// second is only ever charged one time, and a balance never goes below zero.
export async function bill(sql: Sql, id: string, now: Date) {
  const r = await sql(
    `WITH o AS (
       SELECT id, wallet, rate_micro_per_hour AS rate, billed_until AS prev FROM machines
       WHERE id = $1 AND status = 'running' AND billed_until < $2::timestamptz FOR UPDATE
     ), m AS (
       UPDATE machines SET billed_until = $2::timestamptz FROM o WHERE machines.id = o.id RETURNING machines.id
     ), d AS (
       SELECT o.id, o.wallet, floor(o.rate * extract(epoch FROM ($2::timestamptz - o.prev)) / 3600)::bigint AS due FROM o
     ), ab AS (
       SELECT a.wallet, a.balance_micro AS before FROM accounts a JOIN d ON d.wallet = a.wallet FOR UPDATE OF a
     ), a2 AS (
       UPDATE accounts SET balance_micro = accounts.balance_micro - least(d.due, ab.before)
       FROM d JOIN ab ON ab.wallet = d.wallet WHERE accounts.wallet = d.wallet
       RETURNING d.id, d.wallet, d.due, least(d.due, ab.before) AS charged
     ), l AS (
       INSERT INTO ledger (wallet, delta_micro, kind, machine_id) SELECT wallet, -charged, 'usage', id FROM a2 WHERE charged > 0
     ) SELECT due, charged FROM a2`,
    [id, now.toISOString()],
  );
  const m = await sql(`SELECT wallet FROM machines WHERE id = $1`, [id]);
  const left = m.length ? await balance(sql, m[0].wallet) : 0;
  return { charged: r.length ? Number(r[0].charged) : 0, due: r.length ? Number(r[0].due) : 0, balance: left, exhausted: left <= 0 };
}

// Charges up to this moment, then switches the machine off. Pass a wallet to
// make sure only the owner can stop it.
export async function stop(sql: Sql, id: string, now: Date, wallet?: string): Promise<Row | null> {
  const own = wallet ? await sql(`SELECT * FROM machines WHERE id = $1 AND wallet = $2`, [id, w(wallet)]) : await sql(`SELECT * FROM machines WHERE id = $1`, [id]);
  if (!own.length) return null;
  // A machine with a limit is never charged past it, even when we get to it late.
  const cap = capAt(own[0]);
  const at = cap && cap < now ? cap : now;
  await bill(sql, id, at);
  const r = await sql(
    `UPDATE machines SET status = 'stopped', stopped_at = $2 WHERE id = $1 AND status IN ('starting','running') RETURNING *`,
    [id, at.toISOString()],
  );
  return r[0] ?? null;
}

// When a machine with a limit must stop, or null when it has none or hasn't started.
export function capAt(m: Row): Date | null {
  return m.cap_seconds && m.started_at ? new Date(new Date(m.started_at).getTime() + Number(m.cap_seconds) * 1000) : null;
}

export async function runningFor(sql: Sql, wallet: string): Promise<Row[]> {
  return sql(`SELECT * FROM machines WHERE status = 'running' AND wallet = $1 ORDER BY created_at`, [w(wallet)]);
}

export async function liveMachines(sql: Sql): Promise<Row[]> {
  return sql(`SELECT * FROM machines WHERE status = 'running' ORDER BY created_at`);
}

export async function limits(sql: Sql, wallet: string, since: Date) {
  const r = await sql(
    `SELECT count(*) FILTER (WHERE status IN ('starting','running'))::int AS live,
            count(*) FILTER (WHERE created_at > $2)::int AS recent
     FROM machines WHERE wallet = $1`,
    [w(wallet), since.toISOString()],
  );
  return { live: r[0].live as number, recent: r[0].recent as number };
}

export async function account(sql: Sql, wallet: string, allowanceId?: string) {
  const machines = await sql(
    `SELECT m.id, m.label, m.gpu_model, m.gpu_name, m.gpu_count, m.setup, m.rate_micro_per_hour, m.status, m.started_at, m.stopped_at, m.url, m.access, m.note, m.cap_seconds, m.cap_label, m.share_code, m.share_until, m.share_access, m.holder, m.order_spec, m.auto_recover, m.recovered_from, m.allowance_id, m.idle_minutes, m.idle_since, m.gpu_use, m.gpu_mem_used, m.gpu_mem_total, m.gpu_temp, m.gpu_checked_at, m.model_ready, m.model_bytes, m.akash->>'country' AS country, m.akash->'spec'->'hf' AS hf, m.akash->>'stage' AS stage, (m.akash->>'at')::bigint AS ordered_at, (m.akash->>'cheapestUsd')::float AS cheapest_usd, (m.akash->'spec'->>'maxUsdPerHour')::float AS cap_usd,
            coalesce((SELECT json_agg(json_build_object('url', s.url, 'folder', s.folder, 'at', s.created_at) ORDER BY s.created_at DESC) FROM saves s WHERE s.machine_id = m.id AND s.created_at > now() - interval '7 days'), '[]') AS saves,
            coalesce((SELECT -sum(delta_micro) FROM ledger l WHERE l.machine_id = m.id), 0) AS spent_micro
     FROM machines m WHERE m.wallet = $1 AND ($2::uuid IS NULL OR m.allowance_id = $2::uuid) ORDER BY m.created_at DESC LIMIT 50`,
    [w(wallet), allowanceId ?? null],
  );
  return { balanceMicro: await balance(sql, wallet), machines };
}

// Writes this hour's price for each card once, then returns the last week of
// hourly prices per card, oldest first, keyed "model-memoryGb".
export async function priceHistory(sql: Sql, offers: { model: string; memoryGb: number; usdPerHour: number }[]): Promise<Record<string, number[]>> {
  if (offers.length) {
    // One plain value per placeholder, so it runs the same on every driver.
    const values = offers.map((_, i) => `($${i * 3 + 1}, $${i * 3 + 2}, date_trunc('hour', now()), $${i * 3 + 3})`).join(", ");
    await sql(
      `INSERT INTO price_log (model, memory_gb, hour, usd_micro) VALUES ${values} ON CONFLICT DO NOTHING`,
      offers.flatMap((o) => [o.model, o.memoryGb, toMicro(o.usdPerHour)]),
    );
  }
  const rows = await sql(`SELECT model, memory_gb, usd_micro FROM price_log WHERE hour > now() - interval '7 days' ORDER BY hour`);
  const out: Record<string, number[]> = {};
  for (const r of rows) (out[`${r.model}-${r.memory_gb}`] ??= []).push(toUsd(r.usd_micro));
  return out;
}

// How often each card has started when asked, and how long a start took.
export async function startRecord(sql: Sql): Promise<Record<string, { ok: number; failed: number; seconds: number | null }>> {
  const rows = await sql(
    // Only machines that really went to a provider count as started, so test runs stay out.
    `SELECT gpu_model, count(*) FILTER (WHERE started_at IS NOT NULL AND akash_dseq IS NOT NULL)::int AS ok,
            count(*) FILTER (WHERE status = 'failed')::int AS failed,
            percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM started_at - created_at)) FILTER (WHERE started_at IS NOT NULL AND akash_dseq IS NOT NULL) AS secs
     FROM machines WHERE created_at > now() - interval '30 days' GROUP BY gpu_model`,
  );
  const out: Record<string, { ok: number; failed: number; seconds: number | null }> = {};
  for (const r of rows) out[r.gpu_model] = { ok: r.ok, failed: r.failed, seconds: r.secs == null ? null : Math.round(Number(r.secs)) };
  return out;
}

// Gives a running machine a share link that works for `seconds`, or until it
// stops when seconds is null. Sharing again keeps the link and resets the time.
export async function shareMachine(sql: Sql, id: string, wallet: string, code: string, seconds: number | null = null, withAccess = false): Promise<{ code: string; until: string | null } | null> {
  const r = await sql(
    `UPDATE machines SET share_code = coalesce(share_code, $3), share_until = CASE WHEN $4::int IS NULL THEN NULL ELSE now() + make_interval(secs => $4::int) END, share_access = $5
     WHERE id = $1 AND wallet = $2 AND status = 'running' AND url LIKE 'http%' RETURNING share_code, share_until`,
    [id, w(wallet), code, seconds, withAccess],
  );
  return r[0] ? { code: r[0].share_code, until: r[0].share_until ? new Date(r[0].share_until).toISOString() : null } : null;
}
// Ends a share link at once. The next share makes a new one.
// Names a machine, or clears the name when label is empty.
export async function renameMachine(sql: Sql, id: string, wallet: string, label: string): Promise<boolean> {
  const r = await sql(`UPDATE machines SET label = $3 WHERE id = $1 AND wallet = $2 RETURNING id`, [id, w(wallet), label || null]);
  return r.length > 0;
}
export const cleanLabel = (v: unknown) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) : "");
export async function unshareMachine(sql: Sql, id: string, wallet: string): Promise<boolean> {
  const r = await sql(`UPDATE machines SET share_code = NULL, share_until = NULL, share_access = false WHERE id = $1 AND wallet = $2 RETURNING id`, [id, w(wallet)]);
  return r.length > 0;
}
export async function sharedMachine(sql: Sql, code: string): Promise<{ url: string; gpu: string; count: number; setup: string; until: string | null; capAt: string | null; access: string | null } | null> {
  const r = await sql(
    `SELECT url, gpu_name, gpu_count, setup, share_until, started_at, cap_seconds, share_access, access FROM machines
     WHERE share_code = $1 AND status = 'running' AND (share_until IS NULL OR share_until > now())`,
    [code],
  );
  const m = r[0];
  if (!m?.url) return null;
  const cap = m.cap_seconds != null && m.started_at ? new Date(new Date(m.started_at).getTime() + Number(m.cap_seconds) * 1000).toISOString() : null;
  return { url: m.url, gpu: m.gpu_name, count: m.gpu_count, setup: m.setup, until: m.share_until ? new Date(m.share_until).toISOString() : null, capAt: cap, access: m.share_access ? (m.access ?? null) : null };
}

export async function alertsFor(sql: Sql, wallet: string): Promise<Row[]> {
  return sql(`SELECT id, model, memory_gb, below_micro, webhook, created_at FROM alerts WHERE wallet = $1 ORDER BY created_at`, [w(wallet)]);
}
export async function addAlert(sql: Sql, a: { wallet: string; model: string; memoryGb: number | null; belowMicro: number; webhook: string }): Promise<Row | null> {
  const r = await sql(
    `INSERT INTO alerts (wallet, model, memory_gb, below_micro, webhook)
     SELECT $1, $2, $3, $4, $5 WHERE (SELECT count(*) FROM alerts WHERE wallet = $1) < 10 RETURNING id`,
    [w(a.wallet), a.model, a.memoryGb, a.belowMicro, a.webhook],
  );
  return r[0] ?? null;
}
export async function dropAlert(sql: Sql, id: string, wallet?: string): Promise<boolean> {
  const r = wallet ? await sql(`DELETE FROM alerts WHERE id = $1 AND wallet = $2 RETURNING id`, [id, w(wallet)]) : await sql(`DELETE FROM alerts WHERE id = $1 RETURNING id`, [id]);
  return r.length > 0;
}
export async function allAlerts(sql: Sql): Promise<Row[]> {
  return sql(`SELECT id, wallet, model, memory_gb, below_micro, webhook FROM alerts ORDER BY created_at LIMIT 200`);
}

export async function beat(sql: Sql, key: string, value = "ok") {
  await sql(`INSERT INTO meta (key, value, at) VALUES ($1, $2, now()) ON CONFLICT (key) DO UPDATE SET value = $2, at = now()`, [key, value]);
}
export async function lastBeat(sql: Sql, key: string): Promise<Date | null> {
  const r = await sql(`SELECT at FROM meta WHERE key = $1`, [key]);
  return r[0] ? new Date(r[0].at) : null;
}

// Moves a running machine's limit. add is seconds to add to the limit it has
// (or to how long it has run, when it has none); null removes the limit.
export async function moveCap(sql: Sql, id: string, wallet: string, add: number | null): Promise<Row | null> {
  const r = await sql(
    `UPDATE machines SET
       cap_seconds = CASE WHEN $3::int IS NULL THEN NULL
                          ELSE least(604800, coalesce(cap_seconds, ceil(extract(epoch FROM now() - started_at))::int) + $3::int) END,
       cap_label = CASE WHEN $3::int IS NULL THEN NULL ELSE 'at the time you set' END
     WHERE id = $1 AND wallet = $2 AND status = 'running' RETURNING *`,
    [id, w(wallet), add],
  );
  return r[0] ?? null;
}

// Numbers anyone may see. Only machines that really ran on a provider count.
export async function publicStats(sql: Sql) {
  const r = await sql(
    `SELECT count(*) FILTER (WHERE status = 'running')::int AS running,
            count(*)::int AS rentals,
            count(*) FILTER (WHERE started_at > now() - interval '24 hours')::int AS today,
            count(DISTINCT wallet)::int AS wallets,
            coalesce(sum(extract(epoch FROM coalesce(stopped_at, now()) - started_at)), 0)::bigint AS seconds,
            coalesce(min(extract(epoch FROM stopped_at - started_at)) FILTER (WHERE stopped_at IS NOT NULL), 0)::int AS shortest
     FROM machines WHERE started_at IS NOT NULL AND akash_dseq IS NOT NULL`,
  );
  const top = await sql(
    `SELECT gpu_model, count(*)::int AS n FROM machines WHERE started_at IS NOT NULL AND akash_dseq IS NOT NULL GROUP BY gpu_model ORDER BY n DESC LIMIT 1`,
  );
  return { running: r[0].running as number, rentals: r[0].rentals as number, today: r[0].today as number, wallets: r[0].wallets as number, seconds: Number(r[0].seconds), shortest: r[0].shortest as number, topModel: (top[0]?.gpu_model as string) ?? null };
}

// Limit orders.
export async function ordersFor(sql: Sql, wallet: string): Promise<Row[]> {
  return sql(`SELECT * FROM orders WHERE wallet = $1 AND (status IN ('open','filling') OR created_at > now() - interval '7 days') ORDER BY created_at DESC LIMIT 20`, [w(wallet)]);
}
export async function addOrder(sql: Sql, o: { wallet: string; model: string; memoryGb: number | null; setup: string; maxMicro: number; minutes: number; expires: Date }): Promise<Row | null> {
  const r = await sql(
    `INSERT INTO orders (wallet, model, memory_gb, setup, max_micro, minutes, expires_at)
     SELECT $1, $2, $3, $4, $5, $6, $7 WHERE (SELECT count(*) FROM orders WHERE wallet = $1 AND status IN ('open','filling')) < 5 RETURNING *`,
    [w(o.wallet), o.model, o.memoryGb, o.setup, o.maxMicro, o.minutes, o.expires.toISOString()],
  );
  return r[0] ?? null;
}
export async function cancelOrder(sql: Sql, id: string, wallet: string): Promise<boolean> {
  const r = await sql(`UPDATE orders SET status = 'cancelled', done_at = now() WHERE id = $1 AND wallet = $2 AND status = 'open' RETURNING id`, [id, w(wallet)]);
  return r.length > 0;
}
export async function expireOrders(sql: Sql): Promise<number> {
  // An order stuck mid-fill for ten minutes goes back to open so it isn't lost.
  await sql(`UPDATE orders SET status = 'open' WHERE status = 'filling' AND done_at < now() - interval '10 minutes'`);
  const r = await sql(`UPDATE orders SET status = 'expired', done_at = now(), note = 'The price never got there before the order ran out.' WHERE status = 'open' AND expires_at <= now() RETURNING id`);
  return r.length;
}
export async function openOrders(sql: Sql): Promise<Row[]> {
  return sql(`SELECT * FROM orders WHERE status = 'open' ORDER BY created_at LIMIT 100`);
}
// Takes an open order so only one sweep fills it.
export async function takeOrder(sql: Sql, id: string): Promise<boolean> {
  const r = await sql(`UPDATE orders SET status = 'filling', tries = tries + 1, done_at = now() WHERE id = $1 AND status = 'open' RETURNING id`, [id]);
  return r.length > 0;
}
export async function settleOrder(sql: Sql, id: string, status: "open" | "filled" | "failed", f: { machineId?: string; filledMicro?: number; note?: string } = {}) {
  await sql(`UPDATE orders SET status = $2, machine_id = COALESCE($3, machine_id), filled_micro = COALESCE($4, filled_micro), note = $5, done_at = CASE WHEN $2 = 'open' THEN NULL ELSE now() END WHERE id = $1`, [id, status, f.machineId ?? null, f.filledMicro ?? null, f.note ?? null]);
}
export async function noteOrder(sql: Sql, id: string, note: string | null) {
  await sql(`UPDATE orders SET note = $2 WHERE id = $1 AND status = 'open'`, [id, note]);
}

export async function holdPayment(sql: Sql, p: { ref: string; wallet: string; token: string; raw: string; reason: string }) {
  await sql(`INSERT INTO held_payments (ref, wallet, token, raw, reason) VALUES ($1, $2, $3, $4, $5) ON CONFLICT (ref) DO NOTHING`, [p.ref, w(p.wallet), p.token, p.raw, p.reason]);
}
