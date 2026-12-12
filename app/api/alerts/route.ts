import { NextResponse } from "next/server";
import { safeWebhook } from "@/lib/alerts";
import { GPU_NAMES } from "@/lib/catalog";
import { db, guard, no, sessionWallet } from "@/lib/server";
import { addAlert, alertsFor, dropAlert, toMicro, toUsd } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Price alerts for agents and scripts.
// GET lists yours. POST { model, belowUsd, webhook, memoryGb? } adds one.
// DELETE ?id= removes one. When the price drops to belowUsd, Velvet POSTs
// the offer to the webhook once and the alert is gone.
export async function GET(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    const rows = await alertsFor(await db(), wallet);
    return NextResponse.json({ alerts: rows.map((r) => ({ id: r.id, model: r.model, memoryGb: r.memory_gb, belowUsd: toUsd(r.below_micro), webhook: r.webhook })) });
  });
}

export async function POST(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    const body = await req.json().catch(() => ({}));
    const below = Number(body.belowUsd);
    if (typeof body.model !== "string" || !GPU_NAMES[body.model]) return no(400, "Unknown GPU model. Use an id from /api/prices, like rtx3090.");
    if (!(below >= 0.01 && below <= 100)) return no(400, "belowUsd must be between 0.01 and 100.");
    const memoryGb = body.memoryGb == null ? null : Number(body.memoryGb);
    if (memoryGb !== null && !(Number.isInteger(memoryGb) && memoryGb > 0 && memoryGb <= 512)) return no(400, "memoryGb doesn't look right.");
    const webhook = await safeWebhook(body.webhook);
    if (!webhook) return no(400, "webhook must be a public https address.");
    const made = await addAlert(await db(), { wallet, model: body.model, memoryGb, belowMicro: toMicro(below), webhook });
    return made ? NextResponse.json({ id: made.id }) : no(429, "You can keep 10 alerts at a time. Remove one first.");
  });
}

export async function DELETE(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!/^[0-9a-f-]{36}$/.test(id)) return no(400, "That id doesn't look right.");
    return (await dropAlert(await db(), id, wallet)) ? NextResponse.json({ ok: true }) : no(404, "No alert with that id.");
  });
}
