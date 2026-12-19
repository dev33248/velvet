import { NextResponse } from "next/server";
import { SETUPS, type SetupId } from "@/lib/catalog";
import { db } from "@/lib/server";
import { sharedMachine } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// One dark screen in Velvet's look. Everything on it is plain text the server wrote.
function page(title: string, body: string, status = 200) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)} · Velvet</title><link rel="icon" href="/icon.svg">
<style>
*{box-sizing:border-box;margin:0}
html,body{height:100%}
body{background:#030306;color:#f2f2f7;font:17px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;display:grid;place-items:center;padding:24px}
main{width:100%;max-width:440px;text-align:center}
.bars{display:flex;height:6px;border-radius:3px;overflow:hidden;margin:0 auto 40px;width:132px}
.bars i{flex:1}
h1{font-size:34px;line-height:1.15;font-weight:600;letter-spacing:-.02em;margin-bottom:12px}
p{color:#a4a4b4}
.when{margin-top:6px;font-variant-numeric:tabular-nums}
.key{margin:22px 0 0;padding:14px 16px;border:1px solid #23232e;border-radius:12px;background:#0b0b12;color:#dcdce6;font-size:15px;text-align:left;word-break:break-word}
.go{display:inline-block;margin-top:28px;background:#f2f2f7;color:#030306;text-decoration:none;font-weight:600;padding:14px 30px;border-radius:999px}
.go:focus-visible,.own:focus-visible{outline:2px solid #12a8b8;outline-offset:3px}
.own{display:inline-block;margin-top:34px;color:#7c7c8c;font-size:14px}
</style></head><body><main>
<div class="bars" aria-hidden="true"><i style="background:#c0c0c0"></i><i style="background:#c0c000"></i><i style="background:#00c0c0"></i><i style="background:#00c000"></i><i style="background:#c000c0"></i><i style="background:#c00000"></i><i style="background:#0000c0"></i></div>
${body}
<a class="own" href="/market">Rent your own GPU on Velvet</a>
</main></body></html>`;
  return new NextResponse(html, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" } });
}

// A share link for a running machine. It works while the machine runs, and
// until the time its owner picked, if they picked one.
export async function GET(_req: Request, { params }: { params: { code: string } }) {
  const gone = () => page("Link ended", `<h1>This link has ended.</h1><p>The machine stopped, or its owner stopped sharing it.</p>`, 410);
  if (!/^[a-z0-9]{10}$/.test(params.code)) return gone();
  try {
    const m = await sharedMachine(await db(), params.code);
    if (!m || !/^https?:\/\//.test(m.url)) return gone();
    const setup = SETUPS[m.setup as SetupId]?.name ?? "the machine";
    const gpu = `${m.count > 1 ? `${m.count} x ` : ""}${m.gpu}`;
    // The earliest of the share's end and the machine's own stop time.
    const ends = [m.until, m.capAt].filter(Boolean).map((x) => new Date(x!).getTime()).sort((a, b) => a - b)[0];
    const when = ends
      ? `<p class="when">Open until <span data-t="${ends}">${new Date(ends).toUTCString().slice(17, 22)} UTC</span></p><script>document.querySelectorAll("[data-t]").forEach(function(e){e.textContent=new Date(+e.dataset.t).toLocaleString(undefined,{weekday:"short",hour:"numeric",minute:"2-digit"})})</script>`
      : `<p class="when">Open until its owner stops it</p>`;
    return page(
      `${gpu} shared with you`,
      `<h1>Someone shared ${esc(gpu.startsWith("8") || /^[AEFHILMNORSX]/.test(gpu) ? "an" : "a")} ${esc(gpu)} with you.</h1>
<p>It's running ${esc(setup)}, paid for by the person who shared it.</p>${when}
${m.access ? `<p class="key">${esc(m.access)}</p>` : ""}
<a class="go" href="${esc(m.url)}" rel="noreferrer">Open ${esc(setup)}</a>`,
    );
  } catch {
    return gone();
  }
}
