// Price alerts for agents. When a card's price drops to the asked price,
// Velvet calls the agent's address once and forgets the alert.
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { fetchOffers } from "./prices";
import { allAlerts, dropAlert, toUsd, type Sql } from "./store";

// Addresses inside private networks are never called.
function isPrivate(ip: string): boolean {
  if (isIP(ip) === 6) {
    const a = ip.toLowerCase();
    if (a.startsWith("::ffff:")) return isPrivate(a.slice(7));
    return a === "::1" || a === "::" || a.startsWith("fc") || a.startsWith("fd") || a.startsWith("fe8") || a.startsWith("fe9") || a.startsWith("fea") || a.startsWith("feb");
  }
  const p = ip.split(".").map(Number);
  return p[0] === 10 || p[0] === 127 || p[0] === 0 || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168) || (p[0] === 169 && p[1] === 254) || (p[0] === 100 && p[1] >= 64 && p[1] <= 127) || p[0] >= 224;
}

// A webhook must be a public https address.
export async function safeWebhook(raw: unknown): Promise<string | null> {
  if (typeof raw !== "string" || raw.length > 300) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return null;
  if (isIP(u.hostname.replace(/^\[|\]$/g, ""))) return null;
  try {
    const found = await lookup(u.hostname, { all: true });
    if (!found.length || found.some((f) => isPrivate(f.address))) return null;
  } catch {
    return null;
  }
  return u.toString();
}

// Called from the sweep. Returns how many alerts fired.
export async function runAlerts(sql: Sql): Promise<number> {
  const alerts = await allAlerts(sql);
  if (!alerts.length) return 0;
  const offers = await fetchOffers();
  let fired = 0;
  for (const a of alerts) {
    const hit = offers.filter((o) => o.model === a.model && (a.memory_gb == null || o.memoryGb === a.memory_gb) && o.usdPerHour <= toUsd(a.below_micro)).sort((x, y) => x.usdPerHour - y.usdPerHour)[0];
    if (!hit) continue;
    // Check the address again at call time, then forget the alert whether or not the call lands.
    const url = await safeWebhook(a.webhook);
    await dropAlert(sql, a.id);
    if (!url) continue;
    await fetch(url, {
      method: "POST",
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
      headers: { "content-type": "application/json", "user-agent": "velvet-alerts" },
      body: JSON.stringify({ event: "price_alert", model: hit.model, name: hit.name, memoryGb: hit.memoryGb, usdPerHour: hit.usdPerHour, belowUsd: toUsd(a.below_micro), available: hit.available, rent: `https://www.velvet.computer/market?gpu=${hit.model}&gb=${hit.memoryGb}` }),
    }).catch(() => null);
    fired++;
  }
  return fired;
}
