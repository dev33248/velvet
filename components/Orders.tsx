"use client";

import { useCallback, useEffect, useState } from "react";
import { SETUPS, type SetupId } from "@/lib/catalog";

interface Order {
  id: string;
  name: string;
  memoryGb: number | null;
  setup: string;
  maxUsd: number;
  minutes: number;
  status: "open" | "filled" | "cancelled" | "expired" | "failed";
  filledUsd: number | null;
  note: string | null;
  expiresAt: string;
}

const LABEL: Record<Order["status"], string> = { open: "Waiting for the price", filled: "Rented", cancelled: "Cancelled", expired: "Ran out", failed: "Didn't start" };
const length = (m: number) => (m >= 60 ? `${Math.round(m / 6) / 10} hour${m === 60 ? "" : "s"}` : `${m} minutes`);
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

// The signed-in wallet's limit orders, on My machines.
export function Orders() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [busy, setBusy] = useState("");
  const load = useCallback(async () => {
    const r = await fetch("/api/orders", { cache: "no-store" }).catch(() => null);
    if (r?.ok) setOrders((await r.json()).orders ?? []);
  }, []);
  useEffect(() => {
    void load();
    const t = setInterval(load, 30_000);
    return () => clearInterval(t);
  }, [load]);
  // When an order turns into a machine, the list above needs to show it.
  const filled = orders.filter((o) => o.status === "filled").length;
  useEffect(() => {
    if (filled) window.dispatchEvent(new Event("velvet:refresh"));
  }, [filled]);

  async function cancel(id: string) {
    setBusy(id);
    await fetch(`/api/orders?id=${id}`, { method: "DELETE" }).catch(() => null);
    await load();
    setBusy("");
  }

  if (!orders.length)
    return (
      <div className="empty">
        <h3>No orders yet</h3>
        <p>Open any GPU in the marketplace, set the price you want to pay under More options, and it will show up here until the market reaches it.</p>
        <a className="pill" href="/market">
          Browse GPUs
        </a>
      </div>
    );
  return (
    <>
      <h3 className="sub">Your orders</h3>
      <ul className="past orders">
        {orders.map((o) => (
          <li key={o.id}>
            <div>
              <b>
                {o.name}
                {o.memoryGb ? ` ${o.memoryGb} GB` : ""} at ${o.maxUsd.toFixed(2)} an hour or less
              </b>
              <span>
                {SETUPS[o.setup as SetupId]?.name ?? o.setup} for {length(o.minutes)}. {o.note ?? (o.status === "open" ? <>Open until {when(o.expiresAt)}. Nothing is charged while it waits.</> : "")}
              </span>
            </div>
            <em className={o.status === "filled" ? "done" : o.status === "open" ? "wait" : "off"}>{LABEL[o.status]}</em>
            <span className="pastact">
              {o.status === "open" && (
                <button className="link" disabled={busy === o.id} onClick={() => cancel(o.id)}>
                  {busy === o.id ? "Cancelling" : "Cancel order"}
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
