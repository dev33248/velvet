import { NextResponse } from "next/server";
import { db, guard, no, sessionWallet } from "@/lib/server";
import { addWait, myWaits, removeWait } from "@/lib/waitlist";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET: the GPUs this wallet is waiting for.
// POST { model, memoryGb, count?, gpu }: tell me when it's free.
// DELETE { model, memoryGb }: stop waiting.
export async function GET(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    return NextResponse.json({ waits: await myWaits(await db(), wallet) });
  });
}

const valid = (b: Record<string, unknown>) =>
  typeof b.model === "string" && /^[a-z0-9-]{1,40}$/.test(b.model) && Number.isInteger(b.memoryGb) && Number(b.memoryGb) > 0 && Number(b.memoryGb) <= 1024;

export async function POST(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    const b = await req.json().catch(() => ({}));
    if (!valid(b)) return no(400, "Pick a GPU to wait for.");
    const count = b.count == null ? 1 : Number(b.count);
    if (!Number.isInteger(count) || count < 1 || count > 8) return no(400, "count must be 1 to 8.");
    const gpu = String(b.gpu ?? b.model).slice(0, 60);
    const sql = await db();
    if ((await myWaits(sql, wallet)).length >= 10) return no(400, "You can wait for up to 10 GPUs at once.");
    await addWait(sql, wallet, { model: b.model, memoryGb: Number(b.memoryGb), count, gpu });
    return NextResponse.json({ waits: await myWaits(sql, wallet) });
  });
}

export async function DELETE(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    const b = await req.json().catch(() => ({}));
    if (!valid(b)) return no(400, "Pick a GPU.");
    const sql = await db();
    await removeWait(sql, wallet, b.model, Number(b.memoryGb));
    return NextResponse.json({ waits: await myWaits(sql, wallet) });
  });
}
