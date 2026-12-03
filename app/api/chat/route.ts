import { NextResponse } from "next/server";
import { blockedReason } from "@/lib/guard";
import { explain } from "@/lib/gemini";
import { fetchOffers } from "@/lib/prices";
import { parseJob, recommend } from "@/lib/sizing";

export const runtime = "nodejs";

export async function POST(req: Request) {
  let message = "";
  try {
    message = String((await req.json())?.message ?? "").trim();
  } catch {
    /* fall through to the empty-message reply */
  }
  return answer(message);
}

// GET /api/chat?q=... gives the same answer, handy for checking a deployment.
export async function GET(req: Request) {
  return answer((new URL(req.url).searchParams.get("q") ?? "").trim());
}

async function answer(message: string) {
  if (!message) return NextResponse.json({ reply: "Tell me what you want to run and for how long." });
  if (message.length > 1000) return NextResponse.json({ reply: "That's a lot to read. Give me the short version of what you want to run." });

  const blocked = blockedReason(message);
  if (blocked) return NextResponse.json({ reply: blocked });

  let offers;
  try {
    offers = await fetchOffers();
  } catch {
    return NextResponse.json({ reply: "I can't reach the GPU market right now. Try again in a minute." }, { status: 503 });
  }

  const min = Number(process.env.VELVET_MIN_ORDER_USD) || 5;
  const rec = recommend(parseJob(message), offers, min);
  if (!rec) return NextResponse.json({ reply: "Nothing free right now is big enough for that job. Try a smaller model or check back soon." });

  return NextResponse.json({ reply: await explain(message, rec), recommendation: rec });
}
