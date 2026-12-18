// Velvet's service worker. It does three small things and nothing else:
// shows a "no signal" page when a page can't be loaded, shows alerts, and
// opens the right page when an alert is tapped. It never keeps prices,
// balances or anything else from the network: those are always fetched fresh.
const SHELL = "velvet-shell-v1";
const KEEP = ["/offline", "/icons/icon-192.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(KEEP)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== SHELL).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const r = e.request;
  // Only whole-page loads are touched. Everything else goes straight to the network.
  if (r.mode !== "navigate") return;
  e.respondWith(fetch(r).catch(() => caches.match("/offline").then((hit) => hit || new Response("Velvet needs a connection.", { status: 503, headers: { "content-type": "text/plain" } }))));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const to = (e.notification.data && e.notification.data.href) || "/machines";
  const url = new URL(to, self.location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const ours = list.find((c) => new URL(c.url).origin === self.location.origin);
      if (ours) return ours.focus().then((c) => (new URL(url).origin === self.location.origin ? c.navigate(url) : self.clients.openWindow(url)));
      return self.clients.openWindow(url);
    }),
  );
});
