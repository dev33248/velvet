import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/access";
import { db, guard, no, sessionWallet } from "@/lib/server";
import { tgApi, tgBotName, tgChat, tgLinkCode, tgOn, tgSecret, tgUnlink } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET: whether Telegram alerts are switched on and this wallet is connected.
// POST: a one-time link that connects the wallet when opened in Telegram.
// POST { setup: true }: admins only, points the bot at this site.
// DELETE: disconnects the wallet.
export async function GET(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    if (!tgOn()) return NextResponse.json({ on: false, linked: false });
    const chat = await tgChat(await db(), wallet);
    return NextResponse.json({ on: true, linked: !!chat, name: chat?.name ?? null });
  });
}

export async function POST(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    if (!tgOn()) return no(503, "Telegram alerts aren't switched on yet.");
    const body = await req.json().catch(() => ({}));
    if (body.setup === true) {
      if (!isAdmin(wallet)) return no(403, "Admins only.");
      const r = await tgApi("setWebhook", { url: "https://www.velvet.computer/api/telegram", secret_token: tgSecret(), allowed_updates: ["message"], drop_pending_updates: true });
      await tgApi("setMyCommands", { commands: [{ command: "status", description: "What's running and your credit" }, { command: "stop", description: "Turn off alerts" }] });
      return NextResponse.json({ ok: !!r?.ok, telegram: r?.description ?? null });
    }
    const bot = await tgBotName();
    if (!bot) return no(503, "We couldn't reach Telegram. Try again in a minute.");
    const code = await tgLinkCode(await db(), wallet);
    return NextResponse.json({ link: `https://t.me/${bot}?start=${code}` });
  });
}

export async function DELETE(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    await tgUnlink(await db(), { wallet });
    return NextResponse.json({ ok: true });
  });
}
