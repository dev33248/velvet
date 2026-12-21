import { NextResponse } from "next/server";
import { db, guard, no, sessionWallet } from "@/lib/server";
import { deleteSecret, listSecrets, MAX_SECRET_BYTES, MAX_SECRETS, nameProblem, setSecret } from "@/lib/secrets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET: the names of this wallet's secrets, never their values.
// POST { name, value }: add or replace one. DELETE { name }: remove one.
// Only a signed-in wallet manages secrets; agent keys can only use them by name.
export async function GET(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    return NextResponse.json({ secrets: await listSecrets(await db(), wallet) });
  });
}

export async function POST(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    const b = await req.json().catch(() => ({}));
    const name = typeof b.name === "string" ? b.name.trim().toUpperCase() : "";
    const bad = nameProblem(name);
    if (bad) return no(400, bad);
    if (typeof b.value !== "string" || !b.value.length) return no(400, "Paste the value.");
    if (Buffer.byteLength(b.value) > MAX_SECRET_BYTES) return no(400, "That value is too long. Secrets can be up to 8 KB.");
    if (/[\r\n\0]/.test(b.value)) return no(400, "A secret has to be on one line.");
    const sql = await db();
    const have = await listSecrets(sql, wallet);
    if (have.length >= MAX_SECRETS && !have.some((s) => s.name === name)) return no(400, `You can keep up to ${MAX_SECRETS} secrets.`);
    await setSecret(sql, wallet, name, b.value);
    return NextResponse.json({ secrets: await listSecrets(sql, wallet) });
  });
}

export async function DELETE(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    const b = await req.json().catch(() => ({}));
    if (typeof b.name !== "string") return no(400, "Send a name.");
    const sql = await db();
    await deleteSecret(sql, wallet, b.name);
    return NextResponse.json({ secrets: await listSecrets(sql, wallet) });
  });
}
