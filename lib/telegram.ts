// Telegram alerts. A wallet connects a Telegram chat through Velvet's bot, and
// the server messages that chat when a machine is ready, close to its limit,
// stopped, or when credit is running low. Each alert is sent once.
//
// Needs TELEGRAM_BOT_TOKEN, from @BotFather. Without it everything here is off.
import { createHash, randomBytes } from "node:crypto";
import { modelProgress, type AkashState } from "./akash";
import type { Row, Sql } from "./store";

const SITE = "https://www.velvet.computer";
export const tgToken = () => process.env.TELEGRAM_BOT_TOKEN?.trim() || null;
export const tgOn = () => !!tgToken();
// Telegram sends this back on every webhook call, so only Telegram can reach it.
export const tgSecret = () => (tgToken() ? createHash("sha256").update(`velvet-tg:${tgToken()}`).digest("hex").slice(0, 48) : null);

export async function tgApi(method: string, body: Record<string, unknown>): Promise<Record<string, unknown> | null> {
  const t = tgToken();
  if (!t) return null;
  try {
    const r = await fetch(`https://api.telegram.org/bot${t}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(6000),
      cache: "no-store",
    });
    return (await r.json().catch(() => null)) as Record<string, unknown> | null;
  } catch {
    return null;
  }
}

let botName: string | null = null;
export async function tgBotName(): Promise<string | null> {
  if (botName) return botName;
  const r = await tgApi("getMe", {});
  const u = (r?.result as { username?: string } | undefined)?.username;
  if (u) botName = u;
  return botName;
}

export async function tgSend(chatId: number | string, text: string, button?: { label: string; href: string }) {
  return tgApi("sendMessage", {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
    ...(button ? { reply_markup: { inline_keyboard: [[{ text: button.label, url: button.href.startsWith("http") ? button.href : `${SITE}${button.href}` }]] } } : {}),
  });
}

const w = (x: string) => x.toLowerCase();

// A one-time code that ties the next /start in Telegram to this wallet. Lasts 15 minutes.
export async function tgLinkCode(sql: Sql, wallet: string): Promise<string> {
  const code = randomBytes(12).toString("hex");
  await sql(`DELETE FROM tg_codes WHERE created_at < now() - interval '15 minutes' OR wallet = $1`, [w(wallet)]);
  await sql(`INSERT INTO tg_codes (code, wallet) VALUES ($1, $2)`, [code, w(wallet)]);
  return code;
}
export async function tgUseCode(sql: Sql, code: string, chatId: number, name: string | null): Promise<string | null> {
  const r = await sql(`DELETE FROM tg_codes WHERE code = $1 AND created_at > now() - interval '15 minutes' RETURNING wallet`, [code]);
  const wallet = r[0]?.wallet as string | undefined;
  if (!wallet) return null;
  await sql(
    `INSERT INTO tg_chats (wallet, chat_id, name) VALUES ($1, $2, $3) ON CONFLICT (wallet) DO UPDATE SET chat_id = $2, name = $3, created_at = now()`,
    [wallet, chatId, name],
  );
  return wallet;
}
export async function tgChat(sql: Sql, wallet: string): Promise<{ chatId: number; name: string | null } | null> {
  const r = await sql(`SELECT chat_id, name FROM tg_chats WHERE wallet = $1`, [w(wallet)]);
  return r[0] ? { chatId: Number(r[0].chat_id), name: (r[0].name as string) ?? null } : null;
}
export async function tgUnlink(sql: Sql, by: { wallet?: string; chatId?: number }): Promise<number> {
  const r = by.wallet
    ? await sql(`DELETE FROM tg_chats WHERE wallet = $1 RETURNING wallet`, [w(by.wallet)])
    : await sql(`DELETE FROM tg_chats WHERE chat_id = $1 RETURNING wallet`, [by.chatId]);
  return r.length;
}

// Sends one alert to the wallet's chat, at most once per key. Never throws:
// an alert that can't be sent must not get in the way of billing or starting.
export async function tgSay(sql: Sql, wallet: string, key: string, text: string, href = "/machines"): Promise<boolean> {
  if (!tgOn()) return false;
  try {
    const chat = await tgChat(sql, wallet);
    if (!chat) return false;
    const fresh = await sql(`INSERT INTO tg_sent (key) VALUES ($1) ON CONFLICT DO NOTHING RETURNING key`, [key]);
    if (!fresh.length) return false;
    const r = await tgSend(chat.chatId, text, { label: "Open Velvet", href });
    // A chat that blocked the bot is forgotten, so it stops being tried.
    if (r && r.ok === false && (r.error_code === 403 || r.error_code === 400)) await tgUnlink(sql, { chatId: chat.chatId });
    return !!r?.ok;
  } catch {
    return false;
  }
}

const gpuOf = (m: Row) => `${Number(m.gpu_count) > 1 ? `${m.gpu_count} x ` : ""}${m.gpu_name}`;
const mins = (s: number) => (s >= 90 * 60 ? `${Math.round(s / 360) / 10} hours` : `${Math.max(1, Math.round(s / 60))} minutes`);

export const tgReady = (sql: Sql, m: Row) => tgSay(sql, m.wallet, `ready:${m.id}`, `Your ${gpuOf(m)} is ready.`);
export const tgModel = (sql: Sql, m: Row) => tgSay(sql, m.wallet, `model:${m.id}`, `The model on your ${gpuOf(m)} has finished downloading. Chat is ready.`);
export const tgFailed = (sql: Sql, m: Row, note: string) => tgSay(sql, m.wallet, `failed:${m.id}`, `Your ${gpuOf(m)} didn't start. ${note}`, "/market");
export const tgStopped = (sql: Sql, m: Row, note: string) => tgSay(sql, m.wallet, `stopped:${m.id}`, `Your ${gpuOf(m)} stopped. ${note}`);

// Called from the sweep, every few minutes: machines within 15 minutes of
// their limit, and wallets with under 15 minutes of credit. Only wallets that
// connected Telegram are looked at.
export async function runTelegram(sql: Sql): Promise<number> {
  if (!tgOn()) return 0;
  let sent = 0;
  const rows = await sql(
    `SELECT m.id, m.wallet, m.gpu_name, m.gpu_count, m.started_at, m.cap_seconds, m.rate_micro_per_hour, a.balance_micro, m.model_ready, m.akash
     FROM machines m JOIN tg_chats t ON t.wallet = m.wallet LEFT JOIN accounts a ON a.wallet = m.wallet
     WHERE m.status = 'running'`,
  );
  const burn = new Map<string, { rate: number; balance: number }>();
  for (const m of rows) {
    const b = burn.get(m.wallet) ?? { rate: 0, balance: Number(m.balance_micro ?? 0) };
    b.rate += Number(m.rate_micro_per_hour);
    burn.set(m.wallet, b);
    if (m.cap_seconds != null && m.started_at) {
      const left = (new Date(m.started_at).getTime() + Number(m.cap_seconds) * 1000 - Date.now()) / 1000;
      if (left > 30 && left <= 15 * 60 && (await tgSay(sql, m.wallet, `cap:${m.id}:${m.cap_seconds}`, `Your ${gpuOf(m)} stops in about ${mins(left)}, at the limit you set. You can push the limit out on Velvet.`))) sent++;
    }
  }
  // A chat model downloading with nobody watching the page: check it here, a few per run.
  let looked = 0;
  for (const m of rows) {
    const st = m.akash as AkashState | null;
    if (m.model_ready || st?.spec?.hf?.mode !== "chat" || process.env.LAUNCH_MODE !== "live" || looked >= 3) continue;
    looked++;
    const p = await Promise.race([modelProgress(st), new Promise<null>((ok) => setTimeout(() => ok(null), 8000))]).catch(() => null);
    if (!p) continue;
    await sql(`UPDATE machines SET model_checked_at = now(), model_ready = $2, model_bytes = $3 WHERE id = $1`, [m.id, p.ready, p.bytes]);
    if (p.ready && (await tgModel(sql, m))) sent++;
  }
  for (const [wallet, b] of burn) {
    if (b.rate <= 0) continue;
    const left = (b.balance / b.rate) * 3600;
    // One low-credit alert per wallet every 6 hours at most.
    const slot = Math.floor(Date.now() / (6 * 3600_000));
    if (left > 0 && left <= 15 * 60 && (await tgSay(sql, wallet, `low:${wallet}:${slot}`, `About ${mins(left)} of credit left. Everything running stops when it reaches zero, and files on a stopped machine are deleted.`))) sent++;
  }
  // Sent keys only need to outlive the machines they're about.
  await sql(`DELETE FROM tg_sent WHERE at < now() - interval '14 days'`).catch(() => {});
  return sent;
}
