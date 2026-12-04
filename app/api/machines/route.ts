import { NextResponse } from "next/server";
import { canLaunch } from "@/lib/akash";
import { SETUPS, type SetupId } from "@/lib/catalog";
import { begin, Capacity, halt, step } from "@/lib/launch";
import { fetchOffers } from "@/lib/prices";
import { db, guard, no, sessionWallet } from "@/lib/server";
import { balance, createMachine, limits, machine, markRunning, toMicro, toUsd } from "@/lib/store";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_LIVE = 3; // machines one wallet can run at once
const MAX_STARTS_PER_HOUR = 10; // stops start-stop loops from burning launch fees

// POST { model, count, setup } starts a machine for the signed-in wallet.
// POST { advance: id } moves a starting machine forward and reports on it.
// POST { stop: id } stops one.
export async function POST(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    const body = await req.json().catch(() => ({}));
    const sql = await db();

    if (typeof body.stop === "string") {
      const m = await halt(sql, body.stop, wallet);
      return m ? NextResponse.json({ ok: true, status: m.status }) : no(404, "That machine isn't running, or isn't yours.");
    }

    if (typeof body.advance === "string") {
      const own = await machine(sql, body.advance, wallet);
      if (!own) return no(404, "That machine isn't yours.");
      if (own.status === "starting" && own.akash) await step(sql, own.id);
      const m = (await machine(sql, own.id))!;
      return NextResponse.json({ status: m.status, note: m.note });
    }

    // LAUNCH_MODE: "off" (default) refuses. "dry" starts the clock without a
    // real GPU, for testing billing with test credit only. "live" rents on Akash.
    const mode = process.env.LAUNCH_MODE ?? "off";
    if (mode !== "dry" && mode !== "live") return no(503, "Starting machines opens soon.");

    const setup = body.setup as SetupId;
    const count = Number(body.count);
    if (!SETUPS[setup] || !Number.isInteger(count) || count < 1 || count > 8) return no(400, "That order doesn't look right.");
    if (mode === "live" && !canLaunch(setup)) return no(400, `${SETUPS[setup].name} opens soon. Pick another setup for now.`);

    // The price always comes from the live market, never from the browser.
    // Some cards come in two sizes at different prices, so the size is part of the order.
    const sizes = (await fetchOffers()).filter((o) => o.model === body.model).sort((a, b) => a.usdPerHour - b.usdPerHour);
    const offer = sizes.length > 1 ? sizes.find((o) => o.memoryGb === Number(body.memoryGb)) : sizes[0];
    if (!offer || offer.available < count) return no(409, "That GPU just ran out. Pick another.");

    const have = await balance(sql, wallet);
    if (have <= 0) return no(402, "Add credit before starting a machine.");
    const l = await limits(sql, wallet, new Date(Date.now() - 3600_000));
    if (l.live >= MAX_LIVE) return no(429, `You can run ${MAX_LIVE} machines at a time. Stop one first.`);
    if (l.recent >= MAX_STARTS_PER_HOUR) return no(429, "That's a lot of starts in one hour. Try again a little later.");

    const m = await createMachine(sql, { wallet, gpuModel: offer.model, gpuName: sizes.length > 1 ? `${offer.name} ${offer.memoryGb} GB` : offer.name, count, setup, rateMicroPerHour: toMicro(offer.usdPerHour * count) });
    if (mode === "dry") {
      await markRunning(sql, m.id, new Date());
      return NextResponse.json({ id: m.id, status: "running", dryRun: true });
    }
    try {
      await begin(sql, m, offer.akashUsdPerHour, toUsd(have), sizes.length > 1 ? offer.memoryGb : undefined);
    } catch (e) {
      return no(503, e instanceof Capacity ? e.message : "We couldn't place the order. You weren't charged. Try again.");
    }
    return NextResponse.json({ id: m.id, status: "starting" });
  });
}
