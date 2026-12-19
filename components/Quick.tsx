"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useModal, type Account } from "./Wallet";

type Item = { label: string; hint?: string; group: string; href?: string; out?: boolean; run?: () => void; words?: string };
type Offer = { model: string; name: string; memoryGb: number; available: number; usdPerHour: number };

// Quick jump: press Ctrl+K (or ⌘K, or /) anywhere in the app, type a few letters, press Enter.
// It reaches every page, every GPU on the market at today's price, and whatever you have running.
export function Quick({ acct, pages, alerts, onTopup, onAlerts, telegram }: { acct: Account | null; pages: [string, string][]; alerts: boolean; onTopup: () => void; onAlerts: () => void; telegram?: { linked: boolean; toggle: () => void } | null }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const list = useRef<HTMLUListElement>(null);
  useModal(() => setOpen(false), open);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement)?.tagName ?? "") || (e.target as HTMLElement)?.isContentEditable;
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) (e.preventDefault(), setOpen((o) => !o));
      else if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) (e.preventDefault(), setOpen(true));
    };
    const ask = () => setOpen(true);
    window.addEventListener("keydown", key);
    window.addEventListener("velvet:quick", ask);
    return () => (window.removeEventListener("keydown", key), window.removeEventListener("velvet:quick", ask));
  }, []);

  // Prices are fetched the first time it opens, then kept for this visit.
  useEffect(() => {
    if (!open) return;
    setQ("");
    setAt(0);
    if (offers) return;
    fetch("/api/prices")
      .then((r) => r.json())
      .then((d) => setOffers(Array.isArray(d?.offers) ? d.offers : []))
      .catch(() => setOffers([]));
  }, [open]);

  const items = useMemo(() => {
    const out: Item[] = [];
    for (const m of acct?.machines.filter((x) => x.status === "running") ?? []) {
      if (m.url) out.push({ group: "Running", label: `Open ${m.gpu}`, hint: "in a new tab", href: m.url, out: true, words: "machine running open" });
      out.push({ group: "Running", label: `Manage ${m.gpu}`, hint: "limits, link, stop", href: "/machines", words: "machine running stop limit" });
    }
    for (const o of [...(offers ?? [])].sort((a, b) => a.usdPerHour - b.usdPerHour))
      out.push({ group: "Rent", label: `Rent ${o.name}`, hint: `$${o.usdPerHour.toFixed(2)} an hour, ${o.memoryGb} GB, ${o.available} free`, href: `/market?gpu=${encodeURIComponent(o.model)}&gb=${o.memoryGb}`, words: `gpu rent ${o.model} ${o.memoryGb}gb` });
    // The last rental that can be started again in one tap.
    const last = acct?.machines.find((x) => x.status !== "running" && x.status !== "starting" && x.again && x.spentUsd > 0);
    if (last) out.push({ group: "Do", label: `Rent ${last.gpu} again`, hint: "same setup, today's price", href: `/machines?again=${last.id}`, words: "again repeat last rent same" });
    if (acct) out.push({ group: "Do", label: "Add credit", hint: `you have $${acct.balanceUsd.toFixed(2)}`, run: onTopup, words: "top up pay usdg money balance" });
    if (telegram) out.push({ group: "Do", label: telegram.linked ? "Disconnect Telegram" : "Connect Telegram", hint: "alerts in Telegram, even with Velvet closed", run: telegram.toggle, words: "telegram tg bot alerts notify phone" });
    out.push({ group: "Do", label: alerts ? "Turn alerts off" : "Turn alerts on", hint: "a ping when a machine is ready or about to stop", run: onAlerts, words: "notify notification ping alerts" });
    for (const [href, label] of pages) out.push({ group: "Go to", label, href, words: href });
    return out;
  }, [acct, offers, alerts, pages, telegram?.linked, !!telegram]);

  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = items.filter((i) => words.every((w) => `${i.label} ${i.hint ?? ""} ${i.words ?? ""} ${i.group}`.toLowerCase().includes(w)));
  const pick = Math.min(at, Math.max(0, hits.length - 1));

  useEffect(() => {
    list.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [pick, q]);

  if (!open) return null;
  const go = (i?: Item) => {
    if (!i) return;
    setOpen(false);
    if (i.run) return i.run();
    if (i.out) return void window.open(i.href, "_blank", "noopener");
    if (i.href) window.location.href = i.href;
  };

  return (
    <div className="dash-modal">
      <div className="veil quick" role="dialog" aria-modal="true" aria-label="Quick jump" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
        <div className="box quick-box">
          <input
            autoFocus
            value={q}
            placeholder="Jump to a page, a GPU, or a machine"
            aria-label="Search Velvet"
            onChange={(e) => (setQ(e.target.value), setAt(0))}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") (e.preventDefault(), setAt(Math.min(pick + 1, hits.length - 1)));
              else if (e.key === "ArrowUp") (e.preventDefault(), setAt(Math.max(pick - 1, 0)));
              else if (e.key === "Enter") (e.preventDefault(), go(hits[pick]));
            }}
          />
          <ul ref={list} role="listbox">
            {hits.map((i, n) => (
              <li key={i.group + i.label + (i.hint ?? "")} role="option" aria-selected={n === pick} data-group={n === 0 || hits[n - 1].group !== i.group ? i.group : undefined} onMouseMove={() => n !== pick && setAt(n)} onClick={() => go(i)}>
                <b>{i.label}</b>
                {i.hint && <span>{i.hint}</span>}
              </li>
            ))}
            {!hits.length && <li className="none">Nothing matches "{q}".</li>}
          </ul>
          <p className="quick-keys">
            <kbd>↑</kbd>
            <kbd>↓</kbd> to move, <kbd>Enter</kbd> to go, <kbd>Esc</kbd> to close
          </p>
        </div>
      </div>
    </div>
  );
}
