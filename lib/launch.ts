// Ties the Akash steps to the billing records: place the order, move it
// forward, and close it. Used by the machines route and the sweep.
import { randomBytes } from "node:crypto";
import { actBalanceUsd, advance, answers, close, deploy, driverVersion, isOpen, MIN_DRIVER, type AkashState, type LaunchSpec } from "./akash";
import { vastAddress, vastCreate, vastCredit, vastDestroy, vastGet, type VastOffer } from "./vast";
import type { SetupId } from "./catalog";
import { tgFailed, tgReady, tgStopped } from "./telegram";
import { saveWorkspace, startRestore, type Workspace } from "./workspaces";
import { claim, lock, markClosed, markFailed, markRunning, release, setAkash, stop, unlock, type Row, type Sql, bill, capAt } from "./store";

export const MAX_LIVE = 3; // machines one wallet can run at once
export const MAX_STARTS_PER_HOUR = 10; // stops start-stop loops from burning launch fees
const START_LIMIT_MS = 12 * 60_000; // a machine that isn't up by then is cancelled
const CEILING = Math.min(Number(process.env.AKASH_CEILING) || 1.2, 1.24); // how far over the list price we'll pay
const OFFER_LIMIT_MS = 5 * 60_000; // how long to wait for a provider to offer the GPU
const MAX_DEPOSIT_USD = 50; // the most set aside on Akash for one rental
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const text = (e: unknown) => (e instanceof Error ? e.message : String(e));

// Velvet signs every Akash transaction with one wallet, and a wallet can only
// send one at a time. This makes the transactions take turns.
async function oneAtATime<T>(sql: Sql, run: () => Promise<T>): Promise<T> {
  for (let i = 0; i < 16; i++) {
    if (await lock(sql, "akash", new Date(), 45)) {
      try {
        return await run();
      } finally {
        await unlock(sql, "akash");
      }
    }
    await sleep(1500);
  }
  throw new Error("Akash is busy with other orders.");
}

export class Capacity extends Error {}

// Places the order on Akash for a machine that was just created.
export async function begin(sql: Sql, m: Row, akashUsdPerHour: number, balanceUsd: number, ramGi?: number, extra: Pick<LaunchSpec, "custom" | "sshKey" | "region" | "hf" | "envSealed"> = {}, vast?: VastOffer): Promise<void> {
  const spec: LaunchSpec = {
    setup: m.setup as SetupId,
    model: m.gpu_model,
    count: m.gpu_count,
    ramGi,
    // Providers ask 10 to 15% over the list price once CPU, memory and disk
    // are added. Customers pay 1.25x the list price, so 1.2x never sells at a loss.
    maxUsdPerHour: akashUsdPerHour * m.gpu_count * CEILING,
    secret: randomBytes(12).toString("hex"),
    ...extra,
  };
  try {
    if (vast) {
      // Rented from Vast.ai: one call places it, and Vast bills our prepaid account by the second.
      if ((await vastCredit()) < Math.max(5, vast.usdPerHour)) throw new Capacity("We're at capacity right now. Try again a little later.");
      const vastId = await vastCreate(vast.id, spec, `velvet-${m.id}`);
      const state: AkashState = { spec, dseq: `vast:${vastId}`, stage: "vast", supplier: "vast", vastId, at: Date.now(), costUsdPerHour: vast.usdPerHour, country: vast.country ?? undefined };
      await setAkash(sql, m.id, state, "Order placed. The machine is starting.");
      return;
    }
    const have = await actBalanceUsd();
    // Set aside enough to cover the customer's whole balance, within what we hold.
    const deposit = Math.min(MAX_DEPOSIT_USD, Math.max(5, balanceUsd), have - 0.5);
    if (deposit < 5) throw new Capacity("We're at capacity right now. Try again a little later.");
    const state = await oneAtATime(sql, () => deploy(spec, deposit));
    await setAkash(sql, m.id, state, "Order placed. Waiting for a provider to offer this GPU.");
  } catch (e) {
    console.error("launch failed", m.id, e);
    // Keep the real reason, cleaned of long hex strings, so a failed start can be diagnosed from the status page.
    const detail = `${(e as Error)?.name ?? "Error"}: ${String((e as Error)?.message ?? e)}`.replace(/[0-9a-fA-F]{40,}/g, "[hex]").replace(/\s+/g, " ").slice(0, 400);
    await sql(`UPDATE machines SET fail_detail = $2 WHERE id = $1`, [m.id, detail]).catch(() => {});
    await markFailed(sql, m.id, new Date(), e instanceof Capacity ? e.message : "We couldn't place the order. You weren't charged.");
    throw e;
  }
}

// Ends the Akash rental for a machine that's over. Returns false when it
// couldn't be closed, so the sweep tries again.
export async function shut(sql: Sql, m: Row): Promise<boolean> {
  if (!m.akash_dseq) return true;
  try {
    if (String(m.akash_dseq).startsWith("vast:")) await vastDestroy(Number(String(m.akash_dseq).slice(5)));
    else await oneAtATime(sql, () => close(m.akash_dseq));
    await markClosed(sql, m.id);
    return true;
  } catch (e) {
    console.error("close failed", m.id, m.akash_dseq, e);
    return false;
  }
}

// Moves one starting machine forward. Safe to call from several places.
export async function step(sql: Sql, id: string): Promise<void> {
  const m = await claim(sql, id, new Date(), 50);
  if (!m) return;
  try {
    if (m.status !== "starting") return;
    const state = m.akash as AkashState | null;
    const fail = async (note: string) => {
      await markFailed(sql, id, new Date(), note);
      await shut(sql, m);
      await tgFailed(sql, m, note);
    };
    if (!state) return void (await fail("We couldn't place the order. You weren't charged."));
    if (state.supplier === "vast" && state.vastId) return void (await stepVast(sql, m, state, fail));
    if (state.stage === "deployed" && Date.now() - state.at > OFFER_LIMIT_MS) {
      // Keep what happened, so a start that got no usable offer can be diagnosed.
      const cap = state.spec.maxUsdPerHour;
      const detail = state.bidsSeen
        ? `No usable offer in ${OFFER_LIMIT_MS / 60000} min: ${state.bidsSeen} bids, cheapest ${state.cheapestUsd != null ? `$${state.cheapestUsd.toFixed(3)}/h` : "outside the region"}, our cap $${cap.toFixed(3)}/h, region ${state.spec.region ?? "any"}.`
        : `No bids at all in ${OFFER_LIMIT_MS / 60000} min. Cap $${cap.toFixed(3)}/h, region ${state.spec.region ?? "any"}.`;
      await sql(`UPDATE machines SET fail_detail = $2 WHERE id = $1`, [id, detail]).catch(() => {});
      return void (await fail(
        state.cheapestUsd != null && state.cheapestUsd > cap
          ? "Providers wanted more than this GPU's listed price just now, so we cancelled the order. You weren't charged. Try again in a few minutes or pick another GPU."
          : "No provider offered this GPU just now, so we cancelled the order. You weren't charged. Try again or pick another GPU.",
      ));
    }
    // An API model loads its whole weights before it answers, so it gets longer.
    if (Date.now() - state.at > (state.spec.hf?.mode === "api" ? 30 * 60_000 : START_LIMIT_MS)) return void (await fail("The machine didn't come up in time, so we cancelled it. You weren't charged."));
    try {
      const prefer =
        state.stage === "deployed" ? (await sql(`SELECT provider FROM warm WHERE setup = $1 AND at > now() - interval '3 days'`, [state.spec.setup]).catch(() => [])).map((r) => r.provider as string) : [];
      const chat = state.spec.setup === "model" && state.spec.hf?.mode === "chat";
      const avoid = state.stage === "deployed" && chat ? (await sql(`SELECT provider FROM avoid WHERE at > now() - interval '30 days'`).catch(() => [])).map((r) => r.provider as string) : [];
      const r = state.stage === "deployed" ? await oneAtATime(sql, () => advance(state, prefer, avoid)) : await advance(state);
      if (!r.ready) return void (await setAkash(sql, id, r.state, r.waiting));
      // A chat model on a provider with an old GPU driver would run on the CPU.
      // Remember that provider and move the order to another one.
      if (chat) {
        const drv = await driverVersion(r.state).catch(() => null);
        if (drv != null && drv < MIN_DRIVER) {
          if (r.state.provider) await sql(`INSERT INTO avoid (provider, reason) VALUES ($1, $2) ON CONFLICT (provider) DO UPDATE SET at = now(), reason = $2`, [r.state.provider, `driver ${drv}`]).catch(() => {});
          const tries = (state as { retries?: number }).retries ?? 0;
          if (tries >= 2) return void (await fail("We couldn't find a provider that can run this model on the GPU just now, so we cancelled it. You weren't charged. Try again or pick another GPU."));
          await oneAtATime(sql, () => close(state.dseq)); // if this throws, the next pass tries again
          const deposit = Math.min(10, (await actBalanceUsd()) - 0.5);
          if (deposit < 5) return void (await markFailed(sql, id, new Date(), "We're at capacity right now. Try again a little later."));
          const fresh = await oneAtATime(sql, () => deploy(state.spec, deposit));
          return void (await setAkash(sql, id, { ...fresh, retries: tries + 1 }, "That provider's GPU driver was out of date, so we moved your order to another one."));
        }
      }
      await setAkash(sql, id, r.state);
      // If the customer stopped it while it was loading, don't leave it rented.
      if (!(await markRunning(sql, id, new Date(), r.url, state.dseq, r.access))) await shut(sql, m);
      else {
        if (r.state.provider && state.spec.setup !== "custom" && state.spec.setup !== "model")
          await sql(`INSERT INTO warm (provider, setup) VALUES ($1, $2) ON CONFLICT (provider, setup) DO UPDATE SET at = now()`, [r.state.provider, state.spec.setup]).catch(() => {});
        await tgReady(sql, m);
        // Copy the workspace in, in the background on the machine.
        if (m.workspace_id && m.workspace_state === "pending") {
          const [ws] = await sql(`SELECT url, folder FROM workspaces WHERE id = $1`, [m.workspace_id]);
          const ok = ws?.url ? await startRestore({ ...state, ...r.state } as AkashState, ws.url, ws.folder).catch(() => false) : false;
          await sql(`UPDATE machines SET workspace_state = $2 WHERE id = $1`, [id, ok ? "copying" : "failed"]);
        }
      }
    } catch (e) {
      console.error("advance failed", id, e);
      // A provider that accepted the order and then refused the setup won't recover.
      if (/refused the setup/.test(text(e))) await fail("The provider couldn't run this setup, so we cancelled it. You weren't charged. Try again.");
    }
  } finally {
    await release(sql, id);
  }
}

// A Vast machine is ready once Vast says it's running, its port is mapped out,
// and the setup itself answers there.
const VAST_START_LIMIT_MS = 20 * 60_000; // big images can take a while to download on a new host
async function stepVast(sql: Sql, m: Row, state: AkashState, fail: (note: string) => Promise<void>) {
  if (Date.now() - state.at > VAST_START_LIMIT_MS) return void (await fail("The machine didn't come up in time, so we cancelled it. You weren't charged."));
  const inst = await vastGet(state.vastId!).catch(() => undefined);
  if (inst === undefined) return; // Vast didn't answer; try again next pass
  if (inst === null || inst.actual_status === "exited" || (inst.intended_status === "stopped" && inst.actual_status !== "running"))
    return void (await fail("The provider couldn't start this machine, so we cancelled it. You weren't charged. Try again."));
  const addr = inst.actual_status === "running" ? vastAddress(inst, state.spec) : null;
  if (!addr) return void (await setAkash(sql, m.id, state, inst.status_msg ? `Starting: ${String(inst.status_msg).slice(0, 120)}` : "The machine is starting."));
  const live =
    state.spec.setup === "ubuntu-ssh"
      ? await answers(addr.host, addr.port)
      : await fetch(addr.url.replace(/\/lab\?.*$/, "/"), { redirect: "manual", signal: AbortSignal.timeout(8000), cache: "no-store" }).then((r) => r.status < 500, () => false);
  if (!live) return void (await setAkash(sql, m.id, state, "Almost there. The setup is still loading."));
  if (!(await markRunning(sql, m.id, new Date(), addr.url, state.dseq, addr.access))) await shut(sql, m);
  else await tgReady(sql, m);
}

// Stops billing and ends the rental.
export async function halt(sql: Sql, id: string, wallet?: string, note?: string, opts: { skipSave?: boolean } = {}): Promise<Row | null> {
  const m = await stop(sql, id, new Date(), wallet);
  if (!m) return null;
  if (note) await sql(`UPDATE machines SET note = $2 WHERE id = $1`, [id, note]);
  // Billing has stopped. Pack the workspace before the machine goes, unless its
  // copy never finished coming in, so a half-empty folder can't replace a good copy.
  if (!opts.skipSave && m.workspace_id && m.workspace_state === "done" && m.akash && process.env.LAUNCH_MODE === "live") {
    const [ws] = await sql(`SELECT * FROM workspaces WHERE id = $1`, [m.workspace_id]);
    if (ws) {
      const w: Workspace = { id: ws.id, name: ws.name, folder: ws.folder, url: ws.url ?? null, savedAt: null, createdAt: "" };
      const saved = await saveWorkspace(sql, { id: m.id, akash: m.akash as AkashState }, w).then(() => true).catch((e) => (console.error("workspace save on stop failed", m.id, e), false));
      await sql(`UPDATE machines SET note = coalesce(note || ' ', '') || $2 WHERE id = $1`, [id, saved ? `Workspace ${ws.name} saved.` : `Workspace ${ws.name} couldn't be saved; the last copy is kept.`]);
    }
  }
  await shut(sql, m);
  // The owner pressing Stop needs no message. Anything else stopping it does.
  if (!wallet) await tgStopped(sql, m, note ?? "");
  return m;
}

export const CAP_NOTE = "Stopped at the limit you set.";
export const BROKE_NOTE = "Stopped because your credit ran out.";

// Charges running machines up to now and stops any that reached their owner's
// limit or ran out of credit. Returns how much was charged and how many stopped.
export async function settle(sql: Sql, machines: Row[]) {
  let charged = 0;
  let stopped = 0;
  const still: Row[] = [];
  for (const m of machines) {
    const cap = capAt(m);
    if (cap && cap.getTime() <= Date.now()) {
      if (await halt(sql, m.id, undefined, CAP_NOTE)) stopped++;
      continue;
    }
    const r = await bill(sql, m.id, new Date());
    charged += r.charged;
    if (r.exhausted) {
      if (await halt(sql, m.id, undefined, BROKE_NOTE)) stopped++;
    } else still.push(m);
  }
  return { charged, stopped, still };
}

// True when Akash has ended a rental we still think is running.
export async function gone(m: Row): Promise<boolean> {
  if (!m.akash_dseq) return false;
  if (String(m.akash_dseq).startsWith("vast:")) {
    const i = await vastGet(Number(String(m.akash_dseq).slice(5))).catch(() => undefined);
    return i === null || (!!i && i.intended_status === "stopped" && i.actual_status !== "running");
  }
  return !(await isOpen(m.akash_dseq).catch(() => true));
}
