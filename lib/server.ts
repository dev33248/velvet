// Server-only helpers: the database connection and wallet sign-in sessions.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { NextResponse } from "next/server";
import { verifyMessage } from "viem";
import { migrate, type Row, type Sql } from "./store";

export class Unavailable extends Error {}

let sql: Sql | null = null;
let migrated: Promise<void> | null = null;

// The database, with its tables created on first use.
export async function db(): Promise<Sql> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Unavailable("The database isn't connected yet.");
  if (!sql) {
    // Next.js caches fetch calls by default, and this driver talks to the
    // database over fetch. Without no-store, a read can return an old answer.
    const run = neon(url, { fetchOptions: { cache: "no-store" } });
    sql = (text, params = []) => run.query(text, params as unknown[]) as Promise<Row[]>;
  }
  migrated ??= migrate(sql).catch((e) => {
    migrated = null;
    throw e;
  });
  await migrated;
  return sql;
}

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Unavailable("Sign-in isn't set up yet.");
  return s;
}
const mac = (text: string) => createHmac("sha256", secret()).update(text).digest("hex");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const isAddress = (a: unknown): a is `0x${string}` => typeof a === "string" && /^0x[0-9a-fA-F]{40}$/.test(a);

const COOKIE = "velvet_session";
const WEEK = 7 * 24 * 3600;

// Step 1 of sign-in: a message for the wallet to sign. Nothing is stored;
// the proof lets us recognise our own message when it comes back.
export function challenge(address: unknown) {
  if (!isAddress(address)) return null;
  const expires = Date.now() + 5 * 60_000;
  const message = `Sign in to Velvet\n\nThis proves you own this wallet. It costs nothing and moves no funds.\n\nWallet: ${address.toLowerCase()}\nCode: ${randomBytes(12).toString("hex")}\nExpires: ${new Date(expires).toISOString()}`;
  return { message, proof: mac(message) };
}

// Step 2: check the signature and hand back a session cookie.
// A program with no browser passes agent: true and gets the same session back
// as a token, to send as "Authorization: Bearer <token>".
export async function signIn(body: { address?: unknown; message?: unknown; proof?: unknown; signature?: unknown; agent?: unknown }) {
  const { address, message, proof, signature } = body;
  if (!isAddress(address) || typeof message !== "string" || typeof proof !== "string" || typeof signature !== "string") return null;
  if (!same(mac(message), proof)) return null;
  if (!message.includes(`Wallet: ${address.toLowerCase()}\n`)) return null;
  const expires = Date.parse(message.split("Expires: ")[1] ?? "");
  if (!expires || expires < Date.now()) return null;
  if (!(await verifyMessage({ address, message, signature: signature as `0x${string}` }).catch(() => false))) return null;

  const wallet = address.toLowerCase();
  const until = Math.floor(Date.now() / 1000) + WEEK;
  const value = `${wallet}.${until}.${mac(`${wallet}.${until}`)}`;
  if (body.agent === true) return NextResponse.json({ wallet, token: value, expires: new Date(until * 1000).toISOString() });
  const res = NextResponse.json({ wallet });
  res.cookies.set(COOKIE, value, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: WEEK });
  return res;
}

// A short-lived session for one wallet, minted on the server only, so the sweep
// can start a scheduled rental through the same route and checks a person uses.
export function serverSession(wallet: string, seconds = 120): string {
  const w = wallet.toLowerCase(), until = Math.floor(Date.now() / 1000) + seconds;
  return `${w}.${until}.${mac(`${w}.${until}`)}`;
}

// The signed-in wallet for this request, or null.
export function sessionWallet(req: Request): string | null {
  const bearer = /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
  const raw = bearer ?? (req.headers.get("cookie") ?? "").split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  if (!raw) return null;
  const [wallet, until, sig] = decodeURIComponent(raw).split(".");
  if (!wallet || !until || !sig || Number(until) < Date.now() / 1000) return null;
  try {
    return same(mac(`${wallet}.${until}`), sig) ? wallet : null;
  } catch {
    return null;
  }
}

// True when the request carries the admin/cron secret.
export function isOperator(req: Request): boolean {
  const s = process.env.CRON_SECRET;
  const got = req.headers.get("authorization") ?? "";
  return !!s && s.length >= 16 && same(got, `Bearer ${s}`);
}

// Turns thrown errors into plain answers, without leaking details.
export async function guard(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof Unavailable) return NextResponse.json({ error: e.message }, { status: 503 });
    console.error(e);
    return NextResponse.json({ error: "Something went wrong on our side. Try again." }, { status: 500 });
  }
}

export const no = (status: number, error: string) => NextResponse.json({ error }, { status });
