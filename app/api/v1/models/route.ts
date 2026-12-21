import { caller } from "@/lib/allowances";
import { db } from "@/lib/server";
import { oaiError, targets } from "@/lib/router";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// OpenAI-style list of the models the caller is running right now.
export async function GET(req: Request) {
  const who = await caller(req, db).catch(() => null);
  if (!who) return oaiError(401, "Send your Velvet agent key as the bearer token. Make one on the Pocket page.", "authentication_error");
  const list = await targets(await db(), who.wallet, null);
  const ids = [...new Set(list.map((t) => t.model))];
  return Response.json({ object: "list", data: ids.map((id) => ({ id, object: "model", owned_by: "velvet", machines: list.filter((t) => t.model === id).length })) });
}
