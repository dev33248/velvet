import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { db } from "@/lib/server";
import { account, toUsd } from "@/lib/store";
import { tgChat, tgSecret, tgSend, tgUnlink, tgUseCode } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const short = (w: string) => `${w.slice(0, 6)}...${w.slice(-4)}`;
const ran = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${Math.max(1, Math.round(s / 60))} min`);

// Telegram calls this for every message sent to the bot. Only private chats
// are answered, and only calls carrying the bot's secret are read.
export async function POST(req: Request) {
  const want = tgSecret();
  const got = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!want || got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want))) return new NextResponse(null, { status: 401 });
  const u = await req.json().catch(() => null);
  const msg = u?.message;
  const chatId = Number(msg?.chat?.id);
  const text = String(msg?.text ?? "").trim();
  if (!msg || msg.chat?.type !== "private" || !Number.isSafeInteger(chatId)) return NextResponse.json({ ok: true });
  try {
    const sql = await db();
    const [cmd, arg] = text.split(/\s+/, 2);
    if (cmd === "/start" && arg && /^[0-9a-f]{24}$/.test(arg)) {
      const name = [msg.from?.first_name, msg.from?.username ? `@${msg.from.username}` : null].filter(Boolean).join(" ").slice(0, 80) || null;
      const wallet = await tgUseCode(sql, arg, chatId, name);
      await tgSend(
        chatId,
        wallet
          ? `Connected to ${short(wallet)}.\n\nYou'll get a message here when a machine is ready, when it's 15 minutes from its limit, when it stops, and when your credit is running low.\n\nSend /status to see what's running, or /stop to turn this off.`
          : "That link has expired. Go back to Velvet and press Connect Telegram again.",
      );
    } else if (cmd === "/stop") {
      const n = await tgUnlink(sql, { chatId });
      await tgSend(chatId, n ? "Done. You won't get alerts here anymore. You can connect again from Velvet any time." : "This chat isn't connected to a wallet.");
    } else if (cmd === "/status") {
      const r = await sql(`SELECT wallet FROM tg_chats WHERE chat_id = $1`, [chatId]);
      const wallet = r[0]?.wallet as string | undefined;
      if (!wallet || !(await tgChat(sql, wallet))) {
        await tgSend(chatId, "This chat isn't connected to a wallet yet. Connect it from velvet.computer.", { label: "Open Velvet", href: "/machines" });
      } else {
        const a = await account(sql, wallet);
        const live = a.machines.filter((m) => m.status === "running" || m.status === "starting");
        const lines = live.map((m) =>
          m.status === "starting" ? `${m.gpu_name}: starting` : `${m.gpu_name}: running ${ran((Date.now() - new Date(m.started_at).getTime()) / 1000)}, $${toUsd(m.rate_micro_per_hour).toFixed(2)} an hour`,
        );
        await tgSend(chatId, `${lines.length ? lines.join("\n") : "Nothing running."}\n\nCredit: $${toUsd(a.balanceMicro).toFixed(2)}`, { label: "Open Velvet", href: "/machines" });
      }
    } else {
      await tgSend(chatId, "This is Velvet's alert bot. To connect it, open My machines on velvet.computer and press Connect Telegram.", { label: "Open Velvet", href: "/machines" });
    }
  } catch (e) {
    console.error("telegram webhook", e);
  }
  // Always 200, so Telegram doesn't keep resending the same message.
  return NextResponse.json({ ok: true });
}
