"use client";

import { useCallback, useEffect, useState } from "react";
import { GPU_NAMES } from "@/lib/catalog";

interface Key {
  id: string;
  name: string;
  budgetUsd: number;
  per: "once" | "day" | "week";
  spentUsd: number;
  heldUsd: number;
  leftUsd: number;
  resetsAt: string | null;
  maxUsdPerHour: number | null;
  maxMinutes: number | null;
  models: string[] | null;
  expiresAt: string | null;
  revoked: boolean;
  expired: boolean;
  running: number;
  lastUsedAt: string | null;
  member: string | null;
}

const money = (n: number) => `$${n.toFixed(2)}`;
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const PER: Record<Key["per"], string> = { once: "in total", day: "a day", week: "a week" };
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const CARDS = [...new Map(Object.entries(GPU_NAMES).map(([id, name]) => [name, id])).entries()].map(([name, id]) => ({ id, name }));

function rules(k: Key) {
  const r = [`${money(k.budgetUsd)} ${PER[k.per]}`];
  if (k.maxUsdPerHour) r.push(`up to ${money(k.maxUsdPerHour)} an hour`);
  if (k.maxMinutes) r.push(`${k.maxMinutes >= 60 ? `${k.maxMinutes / 60} hour` : `${k.maxMinutes} minute`} machines at most`);
  if (k.models) r.push(`only ${k.models.map((m) => GPU_NAMES[m] ?? m).join(", ")}`);
  if (k.expiresAt) r.push(`${k.expired ? "expired" : "until"} ${when(k.expiresAt)}`);
  return r.join(", ");
}

// Pocket: keys that let an AI agent rent GPUs on your credit, inside the
// limits you set. Shown on My machines.
export function Allowances() {
  const [keys, setKeys] = useState<Key[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [token, setToken] = useState("");
  const [copied, setCopied] = useState(false);
  const [f, setF] = useState({ name: "", budget: 20, per: "day" as Key["per"], rate: 0, minutes: 0, models: [] as string[], days: 30, member: "" });
  const [mate, setMate] = useState(false); // the form makes a teammate's pocket, not an agent key

  const load = useCallback(async () => {
    const r = await fetch("/api/allowances", { cache: "no-store" }).catch(() => null);
    if (r?.ok) setKeys((await r.json()).keys ?? []);
  }, []);
  useEffect(() => {
    void load();
    const t = setInterval(load, 30_000);
    window.addEventListener("velvet:refresh", load);
    return () => (clearInterval(t), window.removeEventListener("velvet:refresh", load));
  }, [load]);

  async function make() {
    setBusy("make");
    setMsg("");
    const r = await fetch("/api/allowances", {
      method: "POST",
      body: JSON.stringify({ name: f.name.trim() || (mate ? "Teammate" : "My agent"), ...(mate ? { member: f.member.trim() } : {}), budgetUsd: f.budget, per: f.per, maxUsdPerHour: f.rate || null, maxMinutes: f.minutes || null, models: f.models.length ? f.models : null, expiresInDays: f.days || null }),
    }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (r?.ok) {
      if (d.token) setToken(d.token);
      setOpen(false);
      await load();
    } else setMsg(d?.error ?? "We couldn't reach the server. Try again.");
    setBusy("");
  }

  async function revoke(k: Key) {
    if (!window.confirm(`Revoke ${k.name}? The agent loses access now${k.running ? ` and its ${k.running === 1 ? "machine stops" : `${k.running} machines stop`}` : ""}.`)) return;
    setBusy(k.id);
    await fetch(`/api/allowances?id=${k.id}`, { method: "DELETE" }).catch(() => null);
    window.dispatchEvent(new Event("velvet:refresh"));
    await load();
    setBusy("");
  }

  async function raise(k: Key) {
    const v = window.prompt(`New budget for ${k.name}, in dollars ${PER[k.per]}`, String(k.budgetUsd));
    const n = Number(v);
    if (!v || !(n >= 1 && n <= 5000)) return;
    setBusy(k.id);
    await fetch("/api/allowances", { method: "POST", body: JSON.stringify({ raise: k.id, budgetUsd: n }) }).catch(() => null);
    await load();
    setBusy("");
  }

  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });

  return (
    <>
      <p className="quiet allow-lede">Give an AI agent or a teammate their own pocket to rent GPUs from. They spend your credit, but only what you put in the pocket, and you can take it back at any time.</p>

      {token && (
        <div className="allow-token" role="status">
          <b>Your agent&apos;s key. Copy it now. We only show it once.</b>
          <code data-keep>{token}</code>
          <div>
            <button className="pill" onClick={() => navigator.clipboard.writeText(token).then(() => setCopied(true))}>
              {copied ? "Copied" : "Copy key"}
            </button>
            <button className="pill ghost" onClick={() => (setToken(""), setCopied(false))}>
              Done
            </button>
          </div>
          <span>Give it to the agent as Authorization: Bearer, with the MCP server at velvet.computer/api/mcp. Setup is on the Agents page.</span>
        </div>
      )}

      {keys.length > 0 && (
        <ul className="allow-list">
          {keys.map((k) => {
            const used = Math.min(1, (k.spentUsd + k.heldUsd) / k.budgetUsd);
            const off = k.revoked || k.expired;
            return (
              <li key={k.id} className={off ? "off" : ""}>
                <div className="allow-top">
                  <b>{k.name}</b>
                  <em>{k.member ? `Teammate ${short(k.member)}. ` : ""}{k.revoked ? "Revoked" : k.expired ? "Expired" : k.running ? `${k.running} running` : "Ready"}</em>
                </div>
                {!off && (
                  <div className="allow-bar" aria-label={`${money(k.spentUsd + k.heldUsd)} of ${money(k.budgetUsd)} used`}>
                    <i style={{ width: `${used * 100}%` }} />
                  </div>
                )}
                <span>
                  {off ? rules(k) : <>{money(k.leftUsd)} left{k.per === "once" ? "" : ` ${k.per === "day" ? "today" : "this week"}`}. {money(k.spentUsd)} spent{k.heldUsd > 0 ? `, ${money(k.heldUsd)} set aside for machines running now` : ""}. {rules(k)[0].toUpperCase() + rules(k).slice(1)}.</>}
                </span>
                {!off && (
                  <span className="pastact">
                    <button className="link" disabled={busy === k.id} onClick={() => raise(k)}>
                      Change budget
                    </button>
                    <button className="link" disabled={busy === k.id} onClick={() => revoke(k)}>
                      {busy === k.id ? "Working" : "Revoke"}
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {!open ? (
        <p style={{ marginTop: 12 }}>
          <button className="pill ghost" onClick={() => (setMate(false), setOpen(true))}>
            New pocket for an agent
          </button>{" "}
          <button className="pill ghost" onClick={() => (setMate(true), setOpen(true))}>
            Add a teammate
          </button>
        </p>
      ) : (
        <div className="allow-form">
          {mate && (
            <>
              <h4>Their wallet</h4>
              <div className="opts keep">
                <input type="text" spellCheck={false} placeholder="0x…" aria-label="Your teammate's wallet address" value={f.member} onChange={(e) => set({ member: e.target.value })} />
              </div>
            </>
          )}
          <h4>Name</h4>
          <div className="opts keep">
            <input type="text" maxLength={40} placeholder={mate ? "Like Ada or Design team" : "Like Research bot or Claude"} aria-label={mate ? "A name for your teammate" : "A name for this key"} value={f.name} onChange={(e) => set({ name: e.target.value })} />
          </div>
          <h4>Budget</h4>
          <div className="opts">
            {[5, 20, 50, 200].map((b) => (
              <button key={b} aria-pressed={f.budget === b} onClick={() => set({ budget: b })}>
                ${b}
              </button>
            ))}
            <input type="number" min={1} max={5000} placeholder="Other" aria-label="A different budget in dollars" value={[5, 20, 50, 200].includes(f.budget) ? "" : f.budget} onChange={(e) => set({ budget: Math.min(5000, Math.max(0, Math.round(Number(e.target.value) || 0))) })} />
          </div>
          <div className="opts" style={{ marginTop: 8 }}>
            {(["day", "week", "once"] as const).map((p) => (
              <button key={p} aria-pressed={f.per === p} onClick={() => set({ per: p })}>
                {p === "once" ? "In total" : p === "day" ? "Every day" : "Every week"}
              </button>
            ))}
          </div>
          <h4>Top rate</h4>
          <div className="opts">
            {[[0, "No top rate"], [1, "$1 an hour"], [3, "$3 an hour"], [10, "$10 an hour"]].map(([v, l]) => (
              <button key={v} aria-pressed={f.rate === v} onClick={() => set({ rate: v as number })}>
                {l}
              </button>
            ))}
          </div>
          <h4>Longest a machine can run</h4>
          <div className="opts">
            {[[0, "Up to the budget"], [60, "1 hour"], [240, "4 hours"], [720, "12 hours"]].map(([v, l]) => (
              <button key={v} aria-pressed={f.minutes === v} onClick={() => set({ minutes: v as number })}>
                {l}
              </button>
            ))}
          </div>
          <h4>Which GPUs</h4>
          <div className="opts">
            <button aria-pressed={!f.models.length} onClick={() => set({ models: [] })}>
              Any
            </button>
            {CARDS.map((c) => (
              <button key={c.id} aria-pressed={f.models.includes(c.id)} onClick={() => set({ models: f.models.includes(c.id) ? f.models.filter((x) => x !== c.id) : [...f.models, c.id] })}>
                {c.name}
              </button>
            ))}
          </div>
          <h4>{mate ? "Their access lasts" : "Key works for"}</h4>
          <div className="opts">
            {[[1, "1 day"], [7, "7 days"], [30, "30 days"], [0, "Until I revoke it"]].map(([v, l]) => (
              <button key={v} aria-pressed={f.days === v} onClick={() => set({ days: v as number })}>
                {l}
              </button>
            ))}
          </div>
          <p className="fine" style={{ margin: "12px 0" }}>
            {mate ? "They" : "The agent"} can spend up to {money(f.budget)} {PER[f.per]}{f.rate ? `, never more than ${money(f.rate)} an hour at once` : ""}. Every machine {mate ? "they start" : "it starts"} gets a stop time that fits what&apos;s left, so {mate ? "they" : "it"} can&apos;t go over even if nobody is watching. {mate ? "They sign in with their own wallet and pick your team in the side panel. They see what's left in their budget, never your balance, and can't use your secrets or workspaces." : "It can't move your credit, make keys or touch your own machines."}
          </p>
          {msg && <p className="err">{msg}</p>}
          <div className="opts keep">
            <button className="go" disabled={busy === "make" || !(f.budget >= 1) || (mate && !/^0x[0-9a-fA-F]{40}$/.test(f.member.trim()))} onClick={make}>
              {busy === "make" ? "Making" : mate ? "Add teammate" : "Make pocket"}
            </button>
            <button onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </div>
      )}
    </>
  );
}
