import { NextResponse } from "next/server";
import { db, guard, no, sessionWallet } from "@/lib/server";
import { cleanNote, GIFT_MIN_MICRO, GIFTS_PER_DAY, giftsFor, isWallet, sendGift, sentToday } from "@/lib/gifts";
import { toMicro, toUsd } from "@/lib/store";
import { tgSay } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

// GET: the last gifts this wallet sent or got.
export async function GET(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    return NextResponse.json({ gifts: await giftsFor(await db(), wallet) });
  });
}

// POST { to, usd, note? }: send some of your credit to another wallet.
export async function POST(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    const b = await req.json().catch(() => ({}));
    if (!isWallet(b.to)) return no(400, "That isn't a wallet address. It starts with 0x and has 42 characters.");
    if (b.to.toLowerCase() === wallet.toLowerCase()) return no(400, "That's your own wallet.");
    const usd = Number(b.usd);
    if (!Number.isFinite(usd) || usd <= 0) return no(400, "Pick an amount to send.");
    const micro = toMicro(Math.floor(usd * 100) / 100);
    if (micro < GIFT_MIN_MICRO) return no(400, `Gifts start at $${toUsd(GIFT_MIN_MICRO)}.`);
    if (micro > toMicro(5000)) return no(400, "You can send up to $5,000 at a time.");
    const sql = await db();
    if ((await sentToday(sql, wallet)) >= GIFTS_PER_DAY) return no(429, `You can send ${GIFTS_PER_DAY} gifts a day. Try again tomorrow.`);
    const note = cleanNote(b.note);
    const g = await sendGift(sql, wallet, b.to, micro, note);
    if (!g) return no(400, "You don't have that much credit.");
    await tgSay(sql, b.to, `gift:${g.id}`, `${short(wallet)} sent you $${toUsd(micro).toFixed(2)} of Velvet credit.${note ? `\n\n"${note}"` : ""}`).catch(() => false);
    return NextResponse.json({ ok: true, gift: g, gifts: await giftsFor(sql, wallet) });
  });
}
