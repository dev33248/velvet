import { NextResponse } from "next/server";
import { caller, keyView, usage } from "@/lib/allowances";
import { countryName } from "@/lib/places";
import { markup } from "@/lib/prices";
import { myWaits } from "@/lib/waitlist";
import { listSecrets } from "@/lib/secrets";
import { myWorkspaces } from "@/lib/workspaces";
import { HOLDER_MIN, HOLDER_OFF, holderRate, vvetBalance } from "@/lib/holder";
import { SAVE_FOLDER, savesReady } from "@/lib/saves";
import { db, guard, no } from "@/lib/server";
import { settle } from "@/lib/launch";
import { account, capAt, runningFor, toUsd } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

// The signed-in wallet's balance and machines. Called with an agent key, it
// shows only that key's machines, plus what the key has left to spend.
export async function GET(req: Request) {
  return guard(async () => {
    const who = await caller(req, db);
    if (!who) return no(401, "Sign in with your wallet first, or send a live agent key.");
    const { wallet, key } = who;
    const team = !!who.member; // a teammate sees the team's budget, not the owner's balance or private settings
    const sql = await db();
    // Bring this wallet up to date first, so the numbers are current and a
    // machine that hit its limit or ran out of credit is already stopped.
    await settle(sql, await runningFor(sql, wallet));
    const a = await account(sql, wallet, key?.id);
    const kv = key ? keyView(key, await usage(sql, key)) : null;
    const vvet = await vvetBalance(wallet);
    const spaces = await myWorkspaces(sql, wallet).catch(() => []);
    const burn = a.machines.filter((m) => m.status === "running").reduce((n, m) => n + Number(m.rate_micro_per_hour), 0);
    return NextResponse.json({
      wallet,
      ...(kv ? { key: kv } : {}),
      ...(team ? { team: { owner: wallet, name: String(key!.name) } } : {}),
      canSave: savesReady(),
      // The $VVET holder price: whether this wallet gets it right now, and what it takes.
      holder: { tokens: vvet, min: HOLDER_MIN, off: HOLDER_OFF, on: vvet != null && vvet >= HOLDER_MIN },
      // GPUs this wallet asked to hear about when they come back.
      waits: team ? [] : await myWaits(sql, wallet).catch(() => []),
      // Secret names only, for the rent window's picker.
      workspaces: team ? [] : spaces.map((x) => ({ name: x.name, saved: !!x.url })),
      secretNames: team ? [] : await listSecrets(sql, wallet).then((l) => l.map((x) => x.name)).catch(() => []),
      balanceUsd: team ? Math.min(kv!.leftUsd, toUsd(a.balanceMicro)) : toUsd(a.balanceMicro),
      // How long the credit lasts at the rate of everything running now, or null when nothing is.
      creditSecondsLeft: team ? null : burn > 0 ? Math.floor((a.balanceMicro / burn) * 3600) : null,
      machines: a.machines.map((m) => ({
        id: m.id,
        label: m.label ?? null,
        gpu: m.gpu_name,
        model: m.gpu_model,
        memoryGb: Number(/(\d+) GB$/.exec(m.gpu_name)?.[1] ?? 0) || null,
        count: m.gpu_count,
        setup: m.setup,
        usdPerHour: toUsd(m.rate_micro_per_hour),
        status: m.status,
        startedAt: m.started_at,
        stoppedAt: m.stopped_at,
        url: m.url,
        access: m.status === "running" ? m.access : null,
        note: m.note,
        shareLink: m.status === "running" && m.share_code && (!m.share_until || new Date(m.share_until).getTime() > Date.now()) ? `https://www.velvet.computer/go/${m.share_code}` : null,
        shareUntil: m.status === "running" && m.share_code && m.share_until && new Date(m.share_until).getTime() > Date.now() ? new Date(m.share_until).toISOString() : null,
        shareAccess: !!m.share_access,
        holder: !!m.holder,
        autoRecover: !!m.auto_recover,
        recovered: !!m.recovered_from,
        workspace: m.workspace_id ? { name: spaces.find((x) => x.id === m.workspace_id)?.name ?? "workspace", state: m.workspace_state ?? null } : null,
        // The order it was started with, so the page can offer it again in one tap.
        again: m.order_spec ? { capUsd: m.order_spec.capUsd ?? null, capMinutes: m.order_spec.capMinutes ?? null, idleMinutes: m.order_spec.idleMinutes ?? null, region: m.order_spec.region ?? null, hf: m.order_spec.hf ?? null, mode: m.order_spec.mode ?? null } : null,
        capLabel: m.cap_label ?? null,
        capAt: m.status === "running" ? (capAt(m)?.toISOString() ?? null) : null,
        spentUsd: toUsd(m.spent_micro),
        location: m.country ? countryName(m.country) : null,
        // Where a starting machine is: ordered (waiting for a provider) or loading (provider found).
        stage: m.status === "starting" ? (m.stage === "leased" ? "loading" : "ordered") : null,
        orderedAt: m.status === "starting" && m.ordered_at ? new Date(Number(m.ordered_at)).toISOString() : null,
        // When providers only offer above the listed price: what the customer would pay to take the cheapest offer.
        askUsdPerHour: m.status === "starting" && m.stage !== "leased" && m.cheapest_usd != null && m.cap_usd != null && m.cheapest_usd > m.cap_usd ? (m.holder ? holderRate(Math.ceil(m.cheapest_usd * markup() * 100) / 100) : Math.ceil(m.cheapest_usd * markup() * 100) / 100) : null,
        byAgent: !!m.allowance_id,
        idleMinutes: m.idle_minutes ?? null,
        // How long the GPU has sat idle so far, in seconds, when idle stop is on.
        idleFor: m.status === "running" && m.idle_minutes && m.idle_since ? Math.floor((Date.now() - new Date(m.idle_since).getTime()) / 1000) : null,
        gpuUse: m.status === "running" ? (m.gpu_use ?? null) : null,
        gpuStats: m.status === "running" && m.gpu_use != null ? { use: m.gpu_use, memUsedMb: m.gpu_mem_used, memTotalMb: m.gpu_mem_total, tempC: m.gpu_temp } : null,
        saveFolder: SAVE_FOLDER[m.setup] ?? "/root",
        saves: (typeof m.saves === "string" ? JSON.parse(m.saves) : m.saves) ?? [],
        hfModel: m.hf ? { repo: m.hf.repo, mode: m.hf.mode } : null,
        // A chat machine is up before its model is: how far the download has got.
        modelLoad: m.status === "running" && m.hf?.mode === "chat" ? { ready: !!m.model_ready, gotGb: m.model_bytes != null ? Number(m.model_bytes) / 1e9 : null, sizeGb: m.hf.sizeGb ?? null } : null,
      })),
    });
  });
}
