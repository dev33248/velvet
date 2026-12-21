"use client";
import { useCallback, useEffect, useState } from "react";

type Info = { name: string; updatedAt: string; length: number };

// The wallet's secrets: names only. Values go in once and never come back out.
export function Secrets() {
  const [list, setList] = useState<Info[] | null>(null);
  const [name, setName] = useState("");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    const r = await fetch("/api/secrets", { cache: "no-store" }).catch(() => null);
    if (r?.ok) setList((await r.json()).secrets ?? []);
  }, []);
  useEffect(() => void load(), [load]);

  async function send(method: "POST" | "DELETE", body: Record<string, string>) {
    setBusy(true);
    setMsg("");
    const r = await fetch("/api/secrets", { method, body: JSON.stringify(body) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (r?.ok) {
      setList(d.secrets ?? []);
      if (method === "POST") {
        setMsg(`${body.name} saved.`);
        setName("");
        setValue("");
      }
    } else setMsg(d?.error ?? "That didn't work. Try again.");
    setBusy(false);
  }

  return (
    <div className="secrets">
      <div className="secret-add">
        <input type="text" maxLength={64} placeholder="NAME, like HF_TOKEN" aria-label="Secret name" value={name} onChange={(e) => setName(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "_"))} />
        <input type="password" autoComplete="off" spellCheck={false} placeholder="Value" aria-label="Secret value" value={value} onChange={(e) => setValue(e.target.value)} />
        <button className="pill" disabled={busy || !name || !value} onClick={() => send("POST", { name, value })}>
          Save secret
        </button>
      </div>
      <p className="fine">Pick secrets in the rent window under More options and they're set as environment variables on the machine. Values are encrypted, never shown again, and never put in links or logs. The provider running your machine can read its environment, like any host can.</p>
      {msg && <p className={msg.endsWith("saved.") ? "fine ok" : "err"}>{msg}</p>}
      {list && list.length > 0 && (
        <ul className="past orders">
          {list.map((s) => (
            <li key={s.name}>
              <div>
                <b className="mono">{s.name}</b>
                <span>{`${"•".repeat(Math.min(12, s.length))}, updated ${new Date(s.updatedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`}</span>
              </div>
              <span className="pastact">
                <button className="link" disabled={busy} onClick={() => send("DELETE", { name: s.name })}>
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {list && !list.length && <p className="fine">No secrets yet.</p>}
    </div>
  );
}
