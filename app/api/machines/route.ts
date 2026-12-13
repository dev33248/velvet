import { NextResponse } from "next/server";
import { canLaunch } from "@/lib/akash";
import { IMAGE_RE, SETUPS, SSH_KEY_RE, type SetupId } from "@/lib/catalog";
import { randomBytes } from "node:crypto";
import { begin, Capacity, halt, step } from "@/lib/launch";
import { fetchOffers } from "@/lib/prices";
import { db, guard, no, sessionWallet } from "@/lib/server";
import { balance, capAt, createMachine, limits, machine, markRunning, moveCap, shareMachine, toMicro, toUsd } from "@/lib/store";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_LIVE = 3; // machines one wallet can run at once
const MAX_STARTS_PER_HOUR = 10; // stops start-stop loops from burning launch fees

// POST { model, count, setup } starts a machine for the signed-in wallet.
// Add capUsd or capMinutes and the machine stops itself at that limit.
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

    // POST { limit: id, addMinutes } pushes a running machine's limit out, or sets one.
    // POST { limit: id, addMinutes: null } removes the limit.
    if (typeof body.limit === "string") {
      const add = body.addMinutes === null ? null : Number(body.addMinutes);
      if (add !== null && !(Number.isInteger(add) && add >= 1 && add <= 10080)) return no(400, "addMinutes must be a whole number from 1 to 10080, or null for no limit.");
      const m = await moveCap(sql, body.limit, wallet, add === null ? null : add * 60);
      return m ? NextResponse.json({ ok: true, capAt: capAt(m)?.toISOString() ?? null }) : no(404, "That machine isn't running, or isn't yours.");
    }

    // POST { share: id } gives a running machine a link that works until it stops.
    if (typeof body.share === "string") {
      const code = await shareMachine(sql, body.share, wallet, randomBytes(8).toString("hex").replace(/[^a-z0-9]/g, "").slice(0, 10).padEnd(10, "0"));
      return code ? NextResponse.json({ link: `https://www.velvet.computer/go/${code}` }) : no(404, "Only a running machine with a web address can be shared.");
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
    // Two setups need something from the customer: an image and port, or a public key.
    const extra: { custom?: { image: string; port: number }; sshKey?: string } = {};
    if (setup === "custom") {
      const image = String(body.image ?? "").trim();
      const port = Number(body.port);
      if (!IMAGE_RE.test(image)) return no(400, "That image name doesn't look right. Use a public image like ghcr.io/you/app:latest.");
      if (!Number.isInteger(port) || port < 1 || port > 65535) return no(400, "Give the port your app listens on, from 1 to 65535.");
      extra.custom = { image, port };
    }
    if (setup === "ubuntu-ssh") {
      const key = String(body.sshKey ?? "").trim();
      if (!SSH_KEY_RE.test(key)) return no(400, "Paste your public SSH key. It starts with ssh-ed25519 or ssh-rsa.");
      extra.sshKey = key;
    }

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

    // An optional limit, in dollars or minutes. Whichever comes first wins.
    const rate = offer.usdPerHour * count;
    const capUsd = body.capUsd == null ? null : Number(body.capUsd);
    const capMinutes = body.capMinutes == null ? null : Number(body.capMinutes);
    if (capUsd !== null && !(capUsd >= 0.01 && capUsd <= 5000)) return no(400, "A spending limit must be between $0.01 and $5,000.");
    if (capMinutes !== null && !(capMinutes >= 1 && capMinutes <= 10080)) return no(400, "A time limit must be between 1 minute and 7 days.");
    const byUsd = capUsd === null ? Infinity : Math.floor((capUsd / rate) * 3600);
    const byTime = capMinutes === null ? Infinity : Math.round(capMinutes * 60);
    const capSeconds = Math.min(byUsd, byTime);
    if (capSeconds !== Infinity && capSeconds < 30) return no(400, "That limit is under 30 seconds on this GPU. Set it a little higher.");
    const capLabel = capSeconds === Infinity ? null : byUsd <= byTime ? `at $${capUsd!.toFixed(2)} spent` : `after ${capMinutes! >= 120 ? `${Math.round(capMinutes! / 6) / 10} hours` : `${capMinutes} minute${capMinutes === 1 ? "" : "s"}`}`;

    const m = await createMachine(sql, { wallet, gpuModel: offer.model, gpuName: sizes.length > 1 ? `${offer.name} ${offer.memoryGb} GB` : offer.name, count, setup, rateMicroPerHour: toMicro(rate), capSeconds: capSeconds === Infinity ? null : capSeconds, capLabel });
    if (mode === "dry") {
      await markRunning(sql, m.id, new Date());
      return NextResponse.json({ id: m.id, status: "running", dryRun: true });
    }
    try {
      await begin(sql, m, offer.akashUsdPerHour, toUsd(have), sizes.length > 1 ? offer.memoryGb : undefined, extra);
    } catch (e) {
      return no(503, e instanceof Capacity ? e.message : "We couldn't place the order. You weren't charged. Try again.");
    }
    return NextResponse.json({ id: m.id, status: "starting" });
  });
}
