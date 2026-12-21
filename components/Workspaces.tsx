"use client";
import { useCallback, useEffect, useState } from "react";

type W = { id: string; name: string; folder: string; saved: boolean; savedAt: string | null; createdAt: string };

// The wallet's workspaces, with remove.
export function Workspaces() {
  const [list, setList] = useState<W[] | null>(null);
  const [busy, setBusy] = useState("");
  const load = useCallback(async () => {
    const r = await fetch("/api/workspaces", { cache: "no-store" }).catch(() => null);
    if (r?.ok) setList((await r.json()).workspaces ?? []);
  }, []);
  useEffect(() => void load(), [load]);
  async function remove(id: string) {
    setBusy(id);
    const r = await fetch("/api/workspaces", { method: "DELETE", body: JSON.stringify({ id }) }).catch(() => null);
    if (r?.ok) setList((await r.json()).workspaces ?? []);
    setBusy("");
  }
  if (list === null) return null;
  if (!list.length)
    return (
      <div className="empty">
        <h3>No workspaces yet</h3>
        <p>Rent any GPU and name a workspace under More options, or press Keep on a running machine. Its folder is saved when the machine stops and copied into the next one you start with it, on any provider.</p>
        <a className="pill" href="/market">
          Browse GPUs
        </a>
      </div>
    );
  return (
    <>
      <ul className="past orders">
        {list.map((w) => (
          <li key={w.id}>
            <div>
              <b>{w.name}</b>
              <span>{`${w.folder}. ${w.savedAt ? `Last saved ${new Date(w.savedAt).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}.` : "Not saved yet. It's saved when its machine stops."}`}</span>
            </div>
            <span className="pastact">
              <button className="link" disabled={busy === w.id} onClick={() => remove(w.id)}>
                Remove
              </button>
            </span>
          </li>
        ))}
      </ul>
      <p className="fine">Each workspace can be up to 2 GB packed. Storage is free while workspaces are new.</p>
    </>
  );
}
