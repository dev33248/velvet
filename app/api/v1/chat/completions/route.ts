import { relay } from "@/lib/routerHandler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

// OpenAI-style. Sent to one of the caller's running API model machines.
export function POST(req: Request) {
  return relay(req, "/v1/chat/completions");
}
