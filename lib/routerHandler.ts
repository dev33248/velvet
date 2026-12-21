import { caller } from "./allowances";
import { db } from "./server";
import { forward, oaiError, pick, targets } from "./router";

// Shared by /api/v1/chat/completions and /api/v1/completions.
export async function relay(req: Request, path: string): Promise<Response> {
  try {
    const who = await caller(req, db);
    if (!who) return oaiError(401, "Send your Velvet agent key as the bearer token. Make one on the Pocket page.", "authentication_error");
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return oaiError(400, "The request body has to be JSON.");
    const list = await targets(await db(), who.wallet, null);
    if (!list.length) return oaiError(404, "You have no running API model machines. Start a Hugging Face model as an API on velvet.computer/market.", "not_found_error");
    const t = pick(list, (body as Record<string, unknown>).model);
    if (!t) return oaiError(404, `None of your running machines serve that model. Running: ${[...new Set(list.map((x) => x.model))].join(", ")}.`, "not_found_error");
    return await forward(t, path, body as Record<string, unknown>);
  } catch (e) {
    if ((e as Error)?.name === "TimeoutError") return oaiError(504, "The machine took too long to answer.", "timeout_error");
    console.error("router", e);
    return oaiError(502, "The machine didn't answer. It may still be loading the model.", "api_error");
  }
}
