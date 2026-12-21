import { NextResponse } from "next/server";
import { db, guard, no, sessionWallet } from "@/lib/server";
import { myWorkspaces, removeWorkspace } from "@/lib/workspaces";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET: this wallet's workspaces. DELETE { id }: remove one and its stored copy.
export async function GET(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    return NextResponse.json({ workspaces: (await myWorkspaces(await db(), wallet)).map(({ url, ...w }) => ({ ...w, saved: !!url })) });
  });
}

export async function DELETE(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    const b = await req.json().catch(() => ({}));
    if (typeof b.id !== "string" || !/^[0-9a-f-]{36}$/.test(b.id)) return no(400, "Send an id.");
    const sql = await db();
    if (!(await removeWorkspace(sql, wallet, b.id))) return no(404, "That workspace isn't yours.");
    return NextResponse.json({ workspaces: (await myWorkspaces(sql, wallet)).map(({ url, ...w }) => ({ ...w, saved: !!url })) });
  });
}
