import { NextResponse } from "next/server";
import { SETUPS, type SetupId } from "@/lib/catalog";
import { fetchOffers } from "@/lib/prices";
import { db, guard, no, sessionWallet } from "@/lib/server";
import { balance, createMachine, limits, markRunning, stop, toMicro } from "@/lib/store";

export const runtime = "nodejs";

const MAX_LIVE = 3; // machines one wallet can run at once
const MAX_STARTS_PER_HOUR = 10; // stops start-stop loops from burning launch fees

// POST { model, count, setup } starts a machine for the signed-in wallet.
// POST { stop: id } stops one.
export async function POST(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    const body = await req.json().catch(() => ({}));
    const sql = await db();

    if (typeof body.stop === "string") {
      const m = await stop(sql, body.stop, new Date(), wallet);
      // Closing the Akash deployment goes here once launching is live.
      return m ? NextResponse.json({ ok: true, status: m.status }) : no(404, "That machine isn't running, or isn't yours.");
    }

    // LAUNCH_MODE: "off" (default) refuses. "dry" starts the clock without a
    // real GPU, for testing billing with test credit only.
    const mode = process.env.LAUNCH_MODE ?? "off";
    if (mode !== "dry") return no(503, "Starting machines opens soon.");

    const setup = body.setup as SetupId;
    const count = Number(body.count);
    if (!SETUPS[setup] || !Number.isInteger(count) || count < 1 || count > 8) return no(400, "That order doesn't look right.");

    // The price always comes from the live market, never from the browser.
    const offer = (await fetchOffers()).filter((o) => o.model === body.model).sort((a, b) => b.memoryGb - a.memoryGb)[0];
    if (!offer || offer.available < count) return no(409, "That GPU just ran out. Pick another.");

    if ((await balance(sql, wallet)) <= 0) return no(402, "Add credit before starting a machine.");
    const l = await limits(sql, wallet, new Date(Date.now() - 3600_000));
    if (l.live >= MAX_LIVE) return no(429, `You can run ${MAX_LIVE} machines at a time. Stop one first.`);
    if (l.recent >= MAX_STARTS_PER_HOUR) return no(429, "That's a lot of starts in one hour. Try again a little later.");

    const m = await createMachine(sql, { wallet, gpuModel: offer.model, gpuName: offer.name, count, setup, rateMicroPerHour: toMicro(offer.usdPerHour * count) });
    await markRunning(sql, m.id, new Date());
    return NextResponse.json({ id: m.id, status: "running", dryRun: true });
  });
}
