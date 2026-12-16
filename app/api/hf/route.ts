import { NextResponse } from "next/server";
import { FEATURED, ModelError, planModel, readModel, repoOf, type ModelMode } from "@/lib/hf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET ?model=<link or owner/name>&mode=chat|api&gb=<card memory>&count=<cards>
// says whether a Hugging Face model fits, what it downloads and what it needs.
// GET with no model lists the one-tap models.
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  if (!q.get("model")) return NextResponse.json({ featured: FEATURED });
  const repo = repoOf(q.get("model") ?? "");
  if (!repo) return NextResponse.json({ ok: false, error: "Paste a Hugging Face model link, like huggingface.co/owner/model." }, { status: 400 });
  const mode: ModelMode = q.get("mode") === "api" ? "api" : "chat";
  const gb = Number(q.get("gb")) || 24;
  const count = Number(q.get("count")) || 1;
  try {
    const plan = planModel(repo, await readModel(repo), mode, gb, count);
    return NextResponse.json({ ok: true, plan });
  } catch (e) {
    if (e instanceof ModelError) return NextResponse.json({ ok: false, error: e.message });
    return NextResponse.json({ ok: false, error: "We couldn't check that model. Try again." }, { status: 500 });
  }
}
