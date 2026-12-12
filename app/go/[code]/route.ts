import { NextResponse } from "next/server";
import { db } from "@/lib/server";
import { sharedUrl } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// A share link for a running machine. It works only while the machine runs.
export async function GET(_req: Request, { params }: { params: { code: string } }) {
  const gone = () =>
    new NextResponse("<!doctype html><meta charset=utf-8><title>Velvet</title><body style=\"font:18px system-ui;padding:12vh 8vw;background:#f4f1ea;color:#0b0b10\"><h1 style=\"font-size:34px\">This machine has stopped.</h1><p>Share links on Velvet only work while the machine is running.</p><p><a href=\"/market\" style=\"color:inherit\">Rent your own on Velvet</a></p>", { status: 410, headers: { "content-type": "text/html; charset=utf-8" } });
  if (!/^[a-z0-9]{10}$/.test(params.code)) return gone();
  try {
    const url = await sharedUrl(await db(), params.code);
    return url ? NextResponse.redirect(url, { status: 302, headers: { "cache-control": "no-store" } }) : gone();
  } catch {
    return gone();
  }
}
