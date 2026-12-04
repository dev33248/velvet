import { NextResponse } from "next/server";
import { db, guard, no } from "@/lib/server";

export const runtime = "nodejs";

// A flood of sign-ups from one server instance gets slowed down.
let recent: number[] = [];

// POST { contact } saves an email or wallet address to be told when vRAM opens.
export async function POST(req: Request) {
  return guard(async () => {
    const { contact } = await req.json().catch(() => ({}));
    const value = typeof contact === "string" ? contact.trim().toLowerCase() : "";
    const email = /^[^\s@]{1,64}@[^\s@]{1,80}\.[a-z]{2,}$/.test(value);
    const wallet = /^0x[0-9a-f]{40}$/.test(value);
    if (!email && !wallet) return no(400, "Enter an email or a wallet address that starts with 0x.");

    const now = Date.now();
    recent = recent.filter((t) => now - t < 60_000);
    if (recent.length >= 30) return no(429, "Lots of sign-ups right now. Try again in a minute.");
    recent.push(now);

    const sql = await db();
    await sql(`INSERT INTO notify (contact, kind) VALUES ($1, $2) ON CONFLICT (contact) DO NOTHING`, [value, email ? "email" : "wallet"]);
    return NextResponse.json({ ok: true });
  });
}
