// Limit orders. A customer names a card, a setup and the most they'll pay per
// hour. The sweep rents it for them the first time the market is at or under
// that price. They pay the market price at that moment, never their maximum,
// and every order carries a time limit so a filled machine always stops itself.
import { canLaunch } from "./akash";
import { GPU_NAMES, ORDER_SETUPS, type SetupId } from "./catalog";
import { begin, MAX_LIVE, MAX_STARTS_PER_HOUR } from "./launch";
import { fetchOffers, type GpuOffer } from "./prices";
import { holderRate, isHolder } from "./holder";
import { balance, createMachine, expireOrders, limits, markRunning, noteOrder, openOrders, settleOrder, takeOrder, toMicro, toUsd, type Row, type Sql } from "./store";

const MAX_TRIES = 3; // failed starts before an order gives up

// Setups that need nothing typed in at start time.
export const orderable = (setup: string): setup is SetupId => (ORDER_SETUPS as string[]).includes(setup) && canLaunch(setup);

export function orderView(o: Row) {
  return {
    id: o.id as string,
    model: o.model as string,
    name: GPU_NAMES[o.model] ?? o.model,
    memoryGb: o.memory_gb as number | null,
    setup: o.setup as string,
    maxUsd: toUsd(o.max_micro),
    minutes: o.minutes as number,
    status: (o.status === "filling" ? "open" : o.status) as string,
    filledUsd: o.filled_micro == null ? null : toUsd(o.filled_micro),
    machineId: (o.machine_id as string | null) ?? null,
    note: (o.note as string | null) ?? null,
    expiresAt: new Date(o.expires_at).toISOString(),
    createdAt: new Date(o.created_at).toISOString(),
  };
}

const match = (o: Row, offers: GpuOffer[]) =>
  offers.filter((x) => x.model === o.model && (o.memory_gb == null || x.memoryGb === o.memory_gb) && x.available >= 1 && x.usdPerHour <= toUsd(o.max_micro)).sort((a, b) => a.usdPerHour - b.usdPerHour)[0];

// Called from the sweep. Fills at most one order per run, because placing a
// rental on Akash takes a while. Returns what happened.
export async function runOrders(sql: Sql, until: number): Promise<{ filled: number; expired: number }> {
  const expired = await expireOrders(sql);
  const mode = process.env.LAUNCH_MODE ?? "off";
  if (mode !== "dry" && mode !== "live") return { filled: 0, expired };
  const open = await openOrders(sql);
  if (!open.length) return { filled: 0, expired };
  const offers = await fetchOffers();
  for (const o of open) {
    if (Date.now() > until) break;
    const offer = match(o, offers);
    if (!offer) continue;
    const have = await balance(sql, o.wallet);
    if (have <= 0) {
      await noteOrder(sql, o.id, "The price got there, but you had no credit. Add credit and we'll try again.");
      continue;
    }
    const l = await limits(sql, o.wallet, new Date(Date.now() - 3600_000));
    if (l.live >= MAX_LIVE || l.recent >= MAX_STARTS_PER_HOUR) {
      await noteOrder(sql, o.id, `The price got there, but you already had ${MAX_LIVE} machines going. We'll try again.`);
      continue;
    }
    if (!(await takeOrder(sql, o.id))) continue;
    const sized = offers.filter((x) => x.model === offer.model).length > 1;
    const holder = await isHolder(o.wallet);
    const paid = holder ? holderRate(offer.usdPerHour) : offer.usdPerHour;
    const m = await createMachine(sql, {
      wallet: o.wallet,
      gpuModel: offer.model,
      gpuName: sized ? `${offer.name} ${offer.memoryGb} GB` : offer.name,
      count: 1,
      setup: o.setup,
      rateMicroPerHour: toMicro(paid),
      holder,
      capSeconds: o.minutes * 60,
      capLabel: `after ${o.minutes >= 120 ? `${Math.round(o.minutes / 6) / 10} hours` : `${o.minutes} minute${o.minutes === 1 ? "" : "s"}`}`,
    });
    const done = { machineId: m.id as string, filledMicro: toMicro(paid) };
    if (mode === "dry") {
      await markRunning(sql, m.id, new Date());
      await settleOrder(sql, o.id, "filled", { ...done, note: `Rented at $${paid.toFixed(2)} an hour${holder ? ", with the $VVET holder price" : ""}.` });
      return { filled: 1, expired };
    }
    try {
      await begin(sql, m, offer.akashUsdPerHour, toUsd(have), sized ? offer.memoryGb : undefined);
      await settleOrder(sql, o.id, "filled", { ...done, note: `Rented at $${paid.toFixed(2)} an hour${holder ? ", with the $VVET holder price" : ""}.` });
      return { filled: 1, expired };
    } catch {
      // The machine is already marked failed and nothing was charged.
      if ((o.tries as number) + 1 >= MAX_TRIES) await settleOrder(sql, o.id, "failed", { note: "The price got there three times but the machine wouldn't start. You weren't charged." });
      else await settleOrder(sql, o.id, "open", { note: "The price got there but the machine didn't start. You weren't charged. We'll try again." });
      return { filled: 0, expired };
    }
  }
  return { filled: 0, expired };
}
