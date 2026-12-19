"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Account } from "./Wallet";

// Telegram alerts for the signed-in wallet. on: the site has a bot.
// linked: this wallet's chat is connected. connect() opens the bot in
// Telegram with a one-time code, then waits for the chat to connect.
export function useTelegram(acct: Account | null) {
  const [s, setS] = useState<{ on: boolean; linked: boolean; name: string | null }>({ on: false, linked: false, name: null });
  const [waiting, setWaiting] = useState(false);
  const stopWait = useRef<() => void>(() => {});
  const read = useCallback(async () => {
    const r = await fetch("/api/telegram/link").then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (r) setS({ on: !!r.on, linked: !!r.linked, name: r.name ?? null });
    return r;
  }, []);
  useEffect(() => {
    if (acct) void read();
    return () => stopWait.current();
  }, [acct?.wallet, read]);

  async function connect() {
    // The tab opens right away, so the browser doesn't block it as a popup.
    const tab = window.open("about:blank", "_blank");
    const r = await fetch("/api/telegram/link", { method: "POST" }).then((x) => x.json()).catch(() => null);
    if (!r?.link) {
      tab?.close();
      window.dispatchEvent(new CustomEvent("velvet:note", { detail: r?.error ?? "Telegram couldn't be reached. Try again." }));
      return;
    }
    if (tab) tab.location.href = r.link;
    else location.href = r.link;
    // Check every 3 seconds for up to 3 minutes whether the chat has connected.
    setWaiting(true);
    let n = 0;
    const t = setInterval(async () => {
      const d = await read();
      if (d?.linked || ++n > 60) {
        clearInterval(t);
        setWaiting(false);
        if (d?.linked) window.dispatchEvent(new CustomEvent("velvet:note", { detail: "Telegram connected. Alerts will arrive there." }));
      }
    }, 3000);
    stopWait.current = () => clearInterval(t);
  }
  async function disconnect() {
    await fetch("/api/telegram/link", { method: "DELETE" }).catch(() => null);
    await read();
    window.dispatchEvent(new CustomEvent("velvet:note", { detail: "Telegram disconnected." }));
  }
  return { ...s, waiting, toggle: () => (s.linked ? disconnect() : connect()) };
}
