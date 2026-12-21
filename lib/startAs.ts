// Starts a rental as a wallet from the server (a schedule, a recovery), through
// POST /api/machines with a two-minute session, so it gets every check, price
// and limit a rental started by hand gets.
import { serverSession } from "./server";

export async function startAs(wallet: string, body: Record<string, unknown>): Promise<{ ok: boolean; id?: string; usdPerHour?: number; error?: string }> {
  try {
    const { POST } = await import("@/app/api/machines/route");
    const r = await POST(new Request("https://www.velvet.computer/api/machines", { method: "POST", headers: { authorization: `Bearer ${serverSession(wallet)}`, "content-type": "application/json" }, body: JSON.stringify(body) }));
    const d = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, id: d.id, usdPerHour: d.usdPerHour } : { ok: false, error: String(d.error ?? "The machine didn't start.") };
  } catch (e) {
    console.error("startAs failed", e);
    return { ok: false, error: "The machine didn't start. You weren't charged." };
  }
}
