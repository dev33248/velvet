"use client";

import { useEffect, useRef, useState } from "react";
import type { Account } from "./Wallet";

const KEY = "velvet.alerts";
const can = () => typeof window !== "undefined" && "Notification" in window;

// Alerts: a browser notification when something you'd otherwise sit and watch for happens.
// A machine is ready, its model finished downloading, it is five minutes from its own limit,
// it stopped, or credit is down to ten minutes. Nothing is sent anywhere; it compares each
// refresh of your account with the one before, in this tab.
export function usePings(acct: Account | null) {
  const [on, setOn] = useState(false);
  const [supported, setSupported] = useState(false);
  const before = useRef<Map<string, { status: string; ready: boolean | null; capLeft: number | null }> | null>(null);
  const lowBefore = useRef<boolean | null>(null);
  const freedBefore = useRef<Set<string>>(new Set());

  useEffect(() => {
    setSupported(can());
    try {
      setOn(localStorage.getItem(KEY) === "1" && can() && Notification.permission === "granted");
    } catch {}
  }, []);

  const toggle = async () => {
    if (on) return (setOn(false), void localStorage.setItem(KEY, "0"));
    if (!can()) return void alertText("This browser can't show notifications.");
    const p = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (p !== "granted") return void alertText("Notifications are blocked for this site. Allow them in your browser's site settings, then try again.");
    localStorage.setItem(KEY, "1");
    setOn(true);
    void say("Alerts are on", "We'll ping you when a machine is ready or about to stop.");
  };

  useEffect(() => {
    if (!acct) return;
    const now = new Map<string, { status: string; ready: boolean | null; capLeft: number | null }>();
    for (const m of acct.machines) now.set(m.id, { status: m.status, ready: m.modelLoad ? m.modelLoad.ready : null, capLeft: m.status === "running" && m.capAt ? (new Date(m.capAt).getTime() - Date.now()) / 1000 : null });
    const low = acct.creditSecondsLeft != null && acct.machines.some((m) => m.status === "running") && acct.creditSecondsLeft < 600;
    const was = before.current;
    // The first look only records where things stand, so opening a page never fires old news.
    if (on && was) {
      for (const m of acct.machines) {
        const a = was.get(m.id), b = now.get(m.id)!;
        if (!a) continue;
        if (a.status !== "running" && b.status === "running") void say(`${m.gpu} is ready`, m.hfModel ? "The machine is up. The model is still downloading." : "Open it from My machines.", "/machines");
        else if (a.status === "running" && b.status !== "running") void say(`${m.gpu} stopped`, m.note || "Billing has stopped. Unused credit stays in your account.", "/machines");
        if (a.ready === false && b.ready === true) void say("Your model is loaded", `${m.gpu} can answer now.`, m.url ?? "/machines");
        if (a.capLeft != null && b.capLeft != null && a.capLeft >= 300 && b.capLeft < 300) void say(`${m.gpu} stops in 5 minutes`, "It's about to reach the limit you set. Add time from My machines.", "/machines");
      }
      if (lowBefore.current === false && low) void say("About 10 minutes of credit left", "Add credit to keep your machine running.", "/machines");
      for (const x of acct.waits ?? []) if (x.freeAt && !freedBefore.current.has(`${x.model}-${x.memoryGb}`)) void say(`${x.gpu} is free again`, "One you were waiting for. They go fast.", `/market?gpu=${x.model}&gb=${x.memoryGb}`);
    }
    freedBefore.current = new Set((acct.waits ?? []).filter((x) => x.freeAt).map((x) => `${x.model}-${x.memoryGb}`));
    before.current = now;
    lowBefore.current = low;
  }, [acct, on]);

  // The tab's title carries what is running, with or without alerts.
  useEffect(() => {
    const n = acct?.machines.filter((m) => m.status === "running").length ?? 0;
    const base = document.title.replace(/^\(\d+ running\) /, "");
    document.title = n ? `(${n} running) ${base}` : base;
    // An installed app wears the count on its icon.
    const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (acct) (n ? nav.setAppBadge?.(n) : nav.clearAppBadge?.())?.catch(() => null);
  }, [acct]);

  return { on, toggle, supported };
}

// Sent through the service worker when there is one: that is the only way a phone
// browser will show it, and it still shows while the tab is in the background.
async function say(title: string, body: string, href?: string) {
  const opts = { body, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", tag: title, data: { href: href ?? "/machines" } };
  try {
    const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    if (reg?.active) return void (await reg.showNotification(title, opts));
  } catch {}
  try {
    const n = new Notification(title, opts);
    n.onclick = () => (window.focus(), href && (href.startsWith("/") ? (window.location.href = href) : window.open(href, "_blank", "noopener")), n.close());
  } catch {}
}
function alertText(t: string) {
  window.dispatchEvent(new CustomEvent("velvet:note", { detail: t }));
}
