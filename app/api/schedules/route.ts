import { NextResponse } from "next/server";
import { SETUPS } from "@/lib/catalog";
import { db, guard, no, sessionWallet } from "@/lib/server";
import { addSchedule, MAX_SCHEDULES, mySchedules, pauseSchedule, removeSchedule, validTz, type Spec } from "@/lib/schedules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET: this wallet's schedules.
// POST { model, memoryGb, count, setup, ...order, gpu, days, startMinute, tz, runMinutes }: a new schedule.
// PATCH { id, paused }: pause or resume. DELETE { id }: remove.
// Only a signed-in wallet can manage schedules, never an agent key.
export async function GET(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    return NextResponse.json({ schedules: await mySchedules(await db(), wallet) });
  });
}

const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() && v.length <= max ? v.trim() : undefined);
const int = (v: unknown, lo: number, hi: number) => (Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi ? (v as number) : undefined);

export async function POST(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    const b = await req.json().catch(() => ({}));
    const model = typeof b.model === "string" && /^[a-z0-9-]{1,40}$/.test(b.model) ? b.model : undefined;
    const memoryGb = int(b.memoryGb, 1, 1024), count = int(b.count ?? 1, 1, 8);
    const setup = typeof b.setup === "string" && b.setup in SETUPS ? b.setup : undefined;
    if (!model || !memoryGb || !count || !setup) return no(400, "Pick a GPU and a setup.");
    const days = Array.isArray(b.days) ? [...new Set(b.days as unknown[])].filter((d) => int(d, 0, 6) !== undefined) as number[] : [];
    if (!days.length) return no(400, "Pick at least one day.");
    const startMinute = int(b.startMinute, 0, 1439);
    if (startMinute === undefined) return no(400, "Pick a start time.");
    const tz = str(b.tz, 64);
    if (!tz || !validTz(tz)) return no(400, "That time zone isn't recognised.");
    const runMinutes = int(b.runMinutes, 5, 1440);
    if (!runMinutes) return no(400, "Each run lasts 5 minutes to 24 hours.");
    // Only the fields a rental takes. Everything is checked again when each run starts.
    const spec: Spec = { model, memoryGb, count, setup };
    const idle = int(b.idleMinutes, 5, 1440); if (idle) spec.idleMinutes = idle;
    const region = str(b.region, 20); if (region) spec.region = region;
    if (setup === "model") { const hf = str(b.hf, 300); if (!hf) return no(400, "Paste the Hugging Face model to run."); spec.hf = hf; spec.mode = b.mode === "api" ? "api" : "chat"; }
    if (setup === "custom") { const image = str(b.image, 300), port = int(b.port, 1, 65535); if (!image || !port) return no(400, "A custom image needs an image name and a port."); spec.image = image; spec.port = port; }
    if (setup === "ubuntu-ssh") { const key = str(b.sshKey, 1400); if (!key) return no(400, "Add your public SSH key."); spec.sshKey = key; }
    if (Array.isArray(b.secrets) && b.secrets.length) {
      const names = [...new Set(b.secrets as unknown[])].filter((n): n is string => typeof n === "string" && /^[A-Z_][A-Z0-9_]{0,63}$/.test(n)).slice(0, 20);
      if (names.length) spec.secrets = names;
    }
    const ws = str(b.workspace, 40); if (ws) spec.workspace = ws;
    if (b.autoRecover === true) spec.autoRecover = true;
    const sql = await db();
    if ((await mySchedules(sql, wallet)).length >= MAX_SCHEDULES) return no(400, `You can have up to ${MAX_SCHEDULES} schedules.`);
    const gpu = (str(b.gpu, 60) ?? model) + (count > 1 ? ` x${count}` : "");
    const s = await addSchedule(sql, wallet, { gpu, spec, days, startMinute, tz, runMinutes });
    return NextResponse.json({ schedule: s });
  });
}

export async function PATCH(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    const b = await req.json().catch(() => ({}));
    if (typeof b.id !== "string" || !/^[0-9a-f-]{36}$/.test(b.id) || typeof b.paused !== "boolean") return no(400, "Send an id and paused.");
    const sql = await db();
    if (!(await pauseSchedule(sql, wallet, b.id, b.paused))) return no(404, "That schedule isn't yours.");
    return NextResponse.json({ schedules: await mySchedules(sql, wallet) });
  });
}

export async function DELETE(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    const b = await req.json().catch(() => ({}));
    if (typeof b.id !== "string" || !/^[0-9a-f-]{36}$/.test(b.id)) return no(400, "Send an id.");
    const sql = await db();
    if (!(await removeSchedule(sql, wallet, b.id))) return no(404, "That schedule isn't yours.");
    return NextResponse.json({ schedules: await mySchedules(sql, wallet) });
  });
}
