import { NextResponse } from "next/server";
import { GPU_NAMES } from "@/lib/catalog";
import { orderable, orderView } from "@/lib/orders";
import { db, guard, no, sessionWallet } from "@/lib/server";
import { addOrder, cancelOrder, ordersFor, toMicro } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Limit orders: rent a card for me when its price is at or under my price.
// GET lists yours. POST { model, setup, maxUsd, minutes, memoryGb?, validHours? }
// places one. DELETE ?id= cancels an open one.
// When it fills you pay the market price at that moment, never more than
// maxUsd, and the machine stops itself after `minutes`.
export async function GET(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    return NextResponse.json({ orders: (await ordersFor(await db(), wallet)).map(orderView) });
  });
}

export async function POST(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (/^Bearer\s+vk_/i.test(req.headers.get("authorization") ?? "")) return no(403, "Agent keys can't place limit orders yet. Rent with rent_gpu, or have the wallet owner place the order.");
    if (!wallet) return no(401, "Sign in with your wallet first.");
    const body = await req.json().catch(() => ({}));
    const max = Number(body.maxUsd);
    const minutes = Number(body.minutes);
    const valid = body.validHours == null ? 24 : Number(body.validHours);
    if (typeof body.model !== "string" || !GPU_NAMES[body.model]) return no(400, "Unknown GPU model. Use an id from /api/prices, like rtx3090.");
    if (typeof body.setup !== "string" || !orderable(body.setup)) return no(400, "Limit orders work with these setups: jupyter, desktop, chat, image-gen.");
    if (!(max >= 0.01 && max <= 100)) return no(400, "maxUsd must be between 0.01 and 100.");
    if (!(Number.isInteger(minutes) && minutes >= 1 && minutes <= 10080)) return no(400, "minutes must be a whole number from 1 to 10080. Every limit order needs a time limit.");
    if (!(valid >= 1 && valid <= 168)) return no(400, "validHours must be between 1 and 168.");
    const memoryGb = body.memoryGb == null ? null : Number(body.memoryGb);
    if (memoryGb !== null && !(Number.isInteger(memoryGb) && memoryGb > 0 && memoryGb <= 512)) return no(400, "memoryGb doesn't look right.");
    const made = await addOrder(await db(), { wallet, model: body.model, memoryGb, setup: body.setup, maxMicro: toMicro(Math.round(max * 100) / 100), minutes, expires: new Date(Date.now() + valid * 3600_000) });
    return made ? NextResponse.json({ order: orderView(made) }) : no(429, "You can keep 5 open orders at a time. Cancel one first.");
  });
}

export async function DELETE(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!/^[0-9a-f-]{36}$/.test(id)) return no(400, "That id doesn't look right.");
    return (await cancelOrder(await db(), id, wallet)) ? NextResponse.json({ ok: true }) : no(404, "No open order with that id.");
  });
}
