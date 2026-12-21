"use client";
import { useCallback, useEffect, useState } from "react";
import { SETUPS, type SetupId } from "@/lib/catalog";
import { describe, type Schedule } from "@/lib/schedules";

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

// The wallet's scheduled rentals, with pause, resume and remove.
export function Schedules() {
  const [list, setList] = useState<Schedule[] | null>(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    const r = await fetch("/api/schedules", { cache: "no-store" }).catch(() => null);
    if (r?.ok) setList((await r.json()).schedules ?? []);
  }, []);
  useEffect(() => {
    void load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);

  async function act(id: string, method: "PATCH" | "DELETE", paused?: boolean) {
    setBusy(id);
    setMsg("");
    const r = await fetch("/api/schedules", { method, body: JSON.stringify(method === "PATCH" ? { id, paused } : { id }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    if (r?.ok) setList(d.schedules ?? []);
    else setMsg(d?.error ?? "That didn't work. Try again.");
    setBusy("");
  }

  if (list === null) return null;
  if (!list.length)
    return (
      <div className="empty">
        <h3>No schedules yet</h3>
        <p>Open any GPU in the marketplace, set it up, then pick days and a time under Or run it on a schedule. Velvet starts it for you every time, and stops it when the run is over.</p>
        <a className="pill" href="/market">
          Browse GPUs
        </a>
      </div>
    );
  return (
    <>
      <ul className="past orders scheds">
        {list.map((s) => {
          const what = s.spec.hf ? String(s.spec.hf).split("/").pop() : SETUPS[s.spec.setup as SetupId]?.name ?? String(s.spec.setup);
          return (
            <li key={s.id}>
              <div>
                <b>{`${s.gpu}, ${what}`}</b>
                <span>{`${describe(s)}, ${s.tz.replace(/_/g, " ")} time.`}</span>
                <span>{s.paused ? "Paused." : s.nextRunAt ? `Next run ${when(s.nextRunAt)}.` : ""}{s.lastNote ? ` Last run: ${s.lastNote}` : ""}</span>
              </div>
              <em className={s.paused ? "off" : "wait"}>{s.paused ? "Paused" : "On"}</em>
              <span className="pastact">
                <button className="link" disabled={busy === s.id} onClick={() => act(s.id, "PATCH", !s.paused)}>
                  {s.paused ? "Resume" : "Pause"}
                </button>
                <button className="link" disabled={busy === s.id} onClick={() => act(s.id, "DELETE")}>
                  Remove
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      {msg && <p className="err">{msg}</p>}
    </>
  );
}
