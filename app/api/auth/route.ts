import { NextResponse } from "next/server";
import { challenge, guard, no, signIn } from "@/lib/server";

export const runtime = "nodejs";

// POST { address }                                  -> a message to sign
// POST { address, message, proof, signature }       -> signs you in
// Add agent: true to the second call to get a token back in place of a cookie.
export async function POST(req: Request) {
  return guard(async () => {
    const body = await req.json().catch(() => ({}));
    if (body.signature) return (await signIn(body)) ?? no(401, "That signature didn't check out. Try signing in again.");
    const c = challenge(body.address);
    return c ? NextResponse.json(c) : no(400, "That doesn't look like a wallet address.");
  });
}

// DELETE signs you out.
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set("velvet_session", "", { path: "/", maxAge: 0 });
  return res;
}
