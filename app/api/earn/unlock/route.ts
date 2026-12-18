import { NextResponse } from "next/server";
import { EARN_COOKIE, earnTicket, rightPassword } from "@/lib/earnGate";

export const dynamic = "force-dynamic";

// A few tries a minute per address. Serverless memory forgets, so every try also waits.
const tries = new Map<string, number[]>();

export async function POST(req: Request) {
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  const now = Date.now(), recent = (tries.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= 5) return NextResponse.json({ error: "Too many tries. Wait a minute." }, { status: 429 });
  tries.set(ip, [...recent, now]);
  await new Promise((r) => setTimeout(r, 700));
  const { password } = await req.json().catch(() => ({ password: "" }));
  if (typeof password !== "string" || !rightPassword(password)) return NextResponse.json({ error: "That's not the password." }, { status: 401 });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(EARN_COOKIE, earnTicket(), { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(EARN_COOKIE);
  return res;
}
