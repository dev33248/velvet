import type { Metadata } from "next";

export const metadata: Metadata = { title: "No signal | Velvet", robots: { index: false, follow: false } };

// Shown by the service worker when a page can't be reached. With no connection the site's
// stylesheets and fonts can't load either, so everything this page needs is written into it.
const css = `
.nosignal{position:fixed;inset:0;z-index:99;display:grid;place-content:center;justify-items:center;gap:14px;padding:24px;text-align:center;background:#030306;color:#fff;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.nosignal i{display:block;width:min(300px,70vw);aspect-ratio:4/3;border-radius:26px;margin-bottom:14px;background:linear-gradient(90deg,#c9c9c9 0 14.286%,#e6e619 0 28.571%,#19e0e6 0 42.857%,#2ee02e 0 57.143%,#e619d2 0 71.429%,#e62222 0 85.714%,#2222d6 0);box-shadow:0 0 0 8px #101016,0 0 0 9px rgba(255,255,255,.14),0 30px 120px -20px rgba(110,110,255,.7);filter:saturate(.25) brightness(.55)}
.nosignal h1{margin:0;font-size:44px;font-weight:600;letter-spacing:-.03em}
.nosignal p{margin:0;max-width:34ch;font-size:16px;line-height:1.5;color:#b9b9c6}
.nosignal a{margin-top:8px;padding:12px 26px;border-radius:999px;background:#fff;color:#06060a;font-weight:600;text-decoration:none}
`;

export default function Page() {
  return (
    <main className="nosignal">
      <style dangerouslySetInnerHTML={{ __html: css }} />
      <i aria-hidden="true" />
      <h1>No signal</h1>
      <p>Velvet needs a connection. Any machine you have running keeps running, and it still stops at the limits you set.</p>
      <a href="/machines">Try again</a>
    </main>
  );
}
