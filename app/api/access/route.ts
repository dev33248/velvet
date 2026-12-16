import { NextResponse } from "next/server";
import { accessStatus, isAdmin } from "@/lib/access";
import { caller } from "@/lib/allowances";
import { db, guard, no, sessionWallet } from "@/lib/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Early access to abliterated models.
// GET: this wallet's status. An admin also gets the requests waiting.
// POST { email, reason }: ask for access. The email is only shown to admins.
// POST { approve: wallet } or { decline: wallet }: an admin decides.
export async function GET(req: Request) {
  return guard(async () => {
    const who = await caller(req, db);
    if (!who) return NextResponse.json({ status: "none", signedIn: false });
    const sql = await db();
    const status = await accessStatus(sql, who.wallet);
    if (!isAdmin(who.wallet) || who.key) return NextResponse.json({ status, signedIn: true });
    const waiting = await sql(`SELECT wallet, contact, reason, created_at FROM early_access WHERE status = 'requested' ORDER BY created_at LIMIT 100`);
    const approved = await sql(`SELECT count(*)::int AS n FROM early_access WHERE status = 'approved'`);
    return NextResponse.json({ status, signedIn: true, admin: true, approved: approved[0].n, waiting });
  });
}

export async function POST(req: Request) {
  return guard(async () => {
    const wallet = sessionWallet(req);
    if (!wallet) return no(401, "Sign in with your wallet first.");
    const body = await req.json().catch(() => ({}));
    const sql = await db();
    const target = typeof body.approve === "string" ? body.approve : typeof body.decline === "string" ? body.decline : null;
    if (target) {
      if (!isAdmin(wallet)) return no(403, "Only an admin can decide on requests.");
      if (!/^0x[0-9a-fA-F]{40}$/.test(target)) return no(400, "That isn't a wallet address.");
      const status = body.approve ? "approved" : "declined";
      // An admin can also let a wallet in that never asked.
      await sql(
        `INSERT INTO early_access (wallet, contact, reason, status, decided_at) VALUES ($1, '', 'added by an admin', $2, now())
         ON CONFLICT (wallet) DO UPDATE SET status = EXCLUDED.status, decided_at = now()`,
        [target.toLowerCase(), status],
      );
      return NextResponse.json({ ok: true, wallet: target.toLowerCase(), status });
    }
    const contact = String(body.email ?? body.contact ?? "").trim().toLowerCase().slice(0, 120);
    const reason = String(body.reason ?? "").trim().slice(0, 500);
    if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(contact)) return no(400, "Add an email we can reach you on.");
    if (reason.length < 10) return no(400, "Tell us in a sentence what you'll use it for.");
    const now = await accessStatus(sql, wallet);
    if (now === "approved") return NextResponse.json({ status: now });
    await sql(
      `INSERT INTO early_access (wallet, contact, reason) VALUES ($1, $2, $3)
       ON CONFLICT (wallet) DO UPDATE SET contact = EXCLUDED.contact, reason = EXCLUDED.reason, status = CASE WHEN early_access.status = 'declined' THEN 'declined' ELSE 'requested' END`,
      [wallet, contact, reason],
    );
    return NextResponse.json({ status: await accessStatus(sql, wallet) });
  });
}
