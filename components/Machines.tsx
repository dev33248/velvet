"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SETUP_ETA, SETUPS, type SetupId } from "@/lib/catalog";
import { PayModal } from "./PayModal";
import { Insights } from "./Insights";
import { short, useAccount, useModal, type GpuReading, type Machine } from "./Wallet";

export const TOPUPS = [1, 5, 10, 25, 50];
const setupName = (m: Machine) => (m.hfModel ? `${m.hfModel.repo.split("/")[1].replace(/-GGUF$/i, "")}${m.hfModel.mode === "api" ? " as an API" : ""}` : (SETUPS[m.setup as SetupId]?.name ?? m.setup));
const card = (m: Machine) => `${m.count > 1 ? `${m.count} x ` : ""}${m.gpu}`;
const title = (m: Machine) => (m.label ? `${m.label} (${card(m)})` : card(m));
const byHour = (m: Machine, secs: number) => Math.max(1, Math.ceil(secs / 3600)) * m.usdPerHour;

// The machine's name, with a small button to give it one or change it.
function Name({ m }: { m: Machine }) {
  const [label, setLabel] = useState(m.label ?? "");
  const [edit, setEdit] = useState(false);
  const [draft, setDraft] = useState(label);
  async function save() {
    const r = await fetch("/api/machines", { method: "POST", body: JSON.stringify({ rename: m.id, label: draft }) }).catch(() => null);
    if (r?.ok) setLabel((await r.json()).label ?? "");
    setEdit(false);
  }
  if (edit)
    return (
      <form className="mname" onSubmit={(e) => (e.preventDefault(), void save())}>
        <input autoFocus value={draft} maxLength={40} placeholder={card(m)} aria-label="Name this machine" onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setEdit(false)} />
        <button className="link">Save</button>
      </form>
    );
  return (
    <h3>
      {label || card(m)}
      {label && <span className="mgpu">{card(m)}</span>}
      <button className="link mname-btn" onClick={() => (setDraft(label), setEdit(true))}>{label ? "Rename" : "Name it"}</button>
    </h3>
  );
}

// Numbers that are counting are drawn as lit clock digits, like the sets on the home page.
const SEGS: Record<string, string> = { "0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc", "5": "afgcd", "6": "afgedc", "7": "abc", "8": "abcdefg", "9": "abcdfg" };
export function Seg({ text, color }: { text: string; color: string }) {
  const H = 100, W = 56, T = 14, g = 1, vh = (H - 3 * T) / 2;
  const out: JSX.Element[] = [];
  let x = 0;
  const bar = (k: string, X: number, Y: number, w: number, h: number, on: boolean) => <rect key={k} x={X} y={Y} width={w} height={h} rx={Math.min(w, h) * 0.3} fill={on ? color : "rgba(255,255,255,.07)"} />;
  [...text].forEach((ch, i) => {
    if (ch === "$") { out.push(<text key={i} x={x} y={H * 0.86} fontSize={H * 0.86} fontWeight={600} fill={color}>$</text>); x += H * 0.6; return; }
    if (ch === ".") { out.push(<circle key={i} cx={x + T * 0.6} cy={H - T * 0.6} r={T * 0.6} fill={color} />); x += T * 2; return; }
    if (ch === ":") { out.push(<circle key={`${i}a`} cx={x + T * 0.6} cy={H * 0.32} r={T * 0.58} fill={color} />, <circle key={`${i}b`} cx={x + T * 0.6} cy={H * 0.68} r={T * 0.58} fill={color} />); x += T * 2; return; }
    const on = SEGS[ch] ?? "";
    out.push(
      bar(`${i}a`, x + T + g, 0, W - 2 * T - 2 * g, T, on.includes("a")), bar(`${i}g`, x + T + g, (H - T) / 2, W - 2 * T - 2 * g, T, on.includes("g")), bar(`${i}d`, x + T + g, H - T, W - 2 * T - 2 * g, T, on.includes("d")),
      bar(`${i}f`, x, T + g, T, vh - 2 * g, on.includes("f")), bar(`${i}b`, x + W - T, T + g, T, vh - 2 * g, on.includes("b")),
      bar(`${i}e`, x, 2 * T + vh + g, T, vh - 2 * g, on.includes("e")), bar(`${i}c`, x + W - T, 2 * T + vh + g, T, vh - 2 * g, on.includes("c")),
    );
    x += W + T * 0.9;
  });
  x -= T * 0.9;
  return (
    <svg className="segd" viewBox={`0 0 ${x} ${H}`} role="img" aria-label={text} style={{ filter: `drop-shadow(0 0 7px ${color}66)` }}>
      {out}
    </svg>
  );
}

function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

// How long something lasts, in plain words.
function span(seconds: number) {
  if (seconds < 90) return `${Math.max(1, Math.round(seconds))} seconds`;
  if (seconds < 5400) return `${Math.round(seconds / 60)} minutes`;
  if (seconds < 172800) return `${Math.round(seconds / 360) / 10} hours`;
  return `${Math.round(seconds / 86400)} days`;
}

// A clock that ticks once a second while something is running.
function useNow(on: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

// Draws a receipt image for a finished rental and saves it, ready to post.
// Every rental as a file a spreadsheet can open.
function saveCsv(machines: Machine[]) {
  const cell = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = [["Card", "Count", "Setup", "Status", "Started", "Stopped", "Seconds", "Price per hour (USD)", "Charged (USD)"].map(cell).join(",")];
  for (const m of machines) {
    const secs = m.startedAt ? Math.round(((m.stoppedAt ? new Date(m.stoppedAt).getTime() : Date.now()) - new Date(m.startedAt).getTime()) / 1000) : 0;
    lines.push([m.gpu, m.count, m.setup, m.status, m.startedAt ?? "", m.stoppedAt ?? "", secs, m.usdPerHour.toFixed(2), m.spentUsd.toFixed(4)].map(cell).join(","));
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
  a.download = "velvet-rentals.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function shareCard(m: Machine, seconds: number) {
  const W = 1200;
  const H = 630;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  await Promise.all([document.fonts.load('500 150px "Outfit"'), document.fonts.load('400 34px "Outfit"')]).catch(() => null);
  const font = (weight: number, px: number) => `${weight} ${px}px "Outfit", system-ui, sans-serif`;
  // The test card behind, slightly dimmed, with scanlines.
  ["#c9c9c9", "#e6e619", "#19e0e6", "#2ee02e", "#e619d2", "#e62222", "#2222d6"].forEach((col, i) => {
    g.fillStyle = col;
    g.fillRect((i * W) / 7, 0, W / 7 + 1, H);
  });
  g.fillStyle = "rgba(0,0,0,0.16)";
  for (let y = 0; y < H; y += 6) g.fillRect(0, y, W, 2);
  // The dark panel the receipt is printed on.
  g.fillStyle = "#0b0b10";
  g.beginPath();
  g.roundRect(40, 40, W - 80, H - 80, 44);
  g.fill();
  g.fillStyle = "#b9bac6";
  g.font = font(400, 36);
  g.fillText(`I rented ${m.count > 1 ? `${m.count} x ` : "an "}${m.gpu} on Velvet`, 96, 138);
  g.shadowColor = "rgba(240,240,40,0.55)";
  g.shadowBlur = 36;
  g.fillStyle = "#f2f23a";
  g.font = font(500, 176);
  g.fillText(`$${m.spentUsd.toFixed(4)}`, 88, 318);
  g.shadowBlur = 0;
  g.fillStyle = "#ffffff";
  g.font = font(500, 60);
  g.fillText(`for ${span(seconds)}`, 96, 408);
  ["#c9c9c9", "#e6e619", "#19e0e6", "#2ee02e", "#e619d2", "#e62222", "#4a4aff"].forEach((col, i) => {
    g.fillStyle = col;
    g.fillRect(96 + (i * (W - 192)) / 7, 462, (W - 192) / 7 + 1, 8);
  });
  g.fillStyle = "#8a8b95";
  g.font = font(400, 30);
  g.fillText("Billed by the second. No minimum.", 96, 532);
  g.fillStyle = "#ffffff";
  g.font = font(600, 32);
  g.textAlign = "right";
  g.fillText("velvet.computer", W - 96, 532);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
  if (!blob) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "velvet-receipt.png";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// A ready-written post about a finished rental. It opens X with the words filled in, and the customer decides whether to send it.
const postLink = (m: Machine, seconds: number) =>
  `https://x.com/intent/post?text=${encodeURIComponent(`I rented ${m.count > 1 ? `${m.count} x ` : "an "}${m.gpu} on Velvet for ${span(seconds)}. It cost $${m.spentUsd.toFixed(4)}.\n\nvelvet.computer`)}`;

// The same order again, opened in the marketplace at today's price.
const againLink = (m: Machine) =>
  `/market?gpu=${encodeURIComponent(m.model ?? "")}${m.memoryGb ? `&gb=${m.memoryGb}` : ""}&setup=${encodeURIComponent(m.setup)}&count=${m.count}`;

function Running({ m, now, left, busy, onStop, canSave }: { m: Machine; now: number; left: number; busy: boolean; onStop: () => void; canSave?: boolean }) {
  const [copied, setCopied] = useState(false);
  const [shared, setShared] = useState(m.shareLink ?? "");
  const [shareUntil, setShareUntil] = useState<string | null>(m.shareUntil ?? null);
  const [sharing, setSharing] = useState("");
  const [shareOpen, setShareOpen] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [shareFor, setShareFor] = useState<number | null>(60);
  const [shareKey, setShareKey] = useState(!!m.shareAccess);
  // A desktop or an API machine needs its password or key to get in, so the owner can choose to pass it on.
  const needsKey = m.setup === "desktop" || m.hfModel?.mode === "api";
  useEffect(() => {
    setShared(m.shareLink ?? "");
    setShareUntil(m.shareUntil ?? null);
  }, [m.shareLink, m.shareUntil]);
  const [limiting, setLimiting] = useState("");
  const [idling, setIdling] = useState("");
  const [folder, setFolder] = useState(m.saveFolder ?? "/root");
  const [saving, setSaving] = useState("");
  async function save() {
    setSaving("Packing and uploading. Big folders take a minute.");
    try {
      const r = await fetch("/api/machines", { method: "POST", body: JSON.stringify({ save: m.id, folder }) });
      const d = await r.json().catch(() => ({}));
      setSaving(r.ok ? "Saved. The link is below and lasts 7 days." : (d.error ?? "That didn't save. Try again."));
      if (r.ok) window.dispatchEvent(new Event("velvet:refresh"));
    } catch {
      setSaving("We couldn't reach the server. Try again.");
    }
  }
  // Live GPU stats, read from inside the machine every 30 seconds while this card is open.
  const [gpu, setGpu] = useState<GpuReading | null>(m.gpuStats ?? null);
  useEffect(() => {
    let on = true;
    const read = async () => {
      const r = await fetch("/api/machines", { method: "POST", body: JSON.stringify({ stats: m.id }) }).then((x) => x.json()).catch(() => null);
      if (on && r?.ok) setGpu({ use: r.use, memUsedMb: r.memUsedMb, memTotalMb: r.memTotalMb, tempC: r.tempC });
    };
    void read();
    const t = setInterval(read, 30_000);
    return () => ((on = false), clearInterval(t));
  }, [m.id]);
  // A chat machine is up before its model is. Until the model is ready, ask
  // every 10 seconds how far the download has got.
  const [load, setLoad] = useState(m.modelLoad ?? null);
  useEffect(() => {
    if (!m.modelLoad || m.modelLoad.ready) return;
    let on = true;
    let t: ReturnType<typeof setTimeout>;
    const read = async () => {
      const r = await fetch("/api/machines", { method: "POST", body: JSON.stringify({ progress: m.id }) }).then((x) => x.json()).catch(() => null);
      if (!on) return;
      if (r?.ok) setLoad({ ready: r.ready, gotGb: r.gotGb, sizeGb: r.sizeGb });
      if (!r?.ready) t = setTimeout(read, 10_000);
    };
    void read();
    return () => ((on = false), clearTimeout(t));
  }, [m.id, m.modelLoad?.ready]);
  async function setIdle(minutes: number | null) {
    setIdling("Saving.");
    try {
      const r = await fetch("/api/machines", { method: "POST", body: JSON.stringify({ idle: m.id, minutes }) });
      const d = await r.json().catch(() => ({}));
      setIdling(r.ok ? (minutes ? "Saved." : "Idle stop is off.") : (d.error ?? "That didn't save. Try again."));
      if (r.ok) window.dispatchEvent(new Event("velvet:refresh"));
    } catch {
      setIdling("We couldn't reach the server. Try again.");
    }
  }
  async function limit(addMinutes: number | null) {
    setLimiting("Saving.");
    try {
      const r = await fetch("/api/machines", { method: "POST", body: JSON.stringify({ limit: m.id, addMinutes }) });
      const d = await r.json().catch(() => ({}));
      setLimiting(r.ok ? (addMinutes === null ? "Limit removed. It runs until you stop it or credit runs out." : "Limit moved.") : (d.error ?? "That didn't save. Try again."));
      if (r.ok) window.dispatchEvent(new Event("velvet:refresh"));
    } catch {
      setLimiting("We couldn't reach the server. Try again.");
    }
  }
  const ssh = m.url?.startsWith("ssh://") ? /^ssh:\/\/([^:]+@[^:]+):(\d+)$/.exec(m.url) : null;
  const sshCmd = ssh ? `ssh ${ssh[1]} -p ${ssh[2]}` : "";
  async function share() {
    setSharing("Making a link.");
    try {
      const r = await fetch("/api/machines", { method: "POST", body: JSON.stringify({ share: m.id, minutes: shareFor, withAccess: needsKey && shareKey }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.link) {
        setShared(d.link);
        setShareUntil(d.until ?? null);
        setShareOpen(false);
        await navigator.clipboard.writeText(d.link).catch(() => {});
        setSharing("Link copied.");
        window.dispatchEvent(new Event("velvet:refresh"));
      } else setSharing(d.error ?? "The link couldn't be made. Try again.");
    } catch {
      setSharing("We couldn't reach the server. Try again.");
    }
  }
  async function unshare() {
    setSharing("Stopping the link.");
    const r = await fetch("/api/machines", { method: "POST", body: JSON.stringify({ unshare: m.id }) }).catch(() => null);
    if (r?.ok) {
      setShared("");
      setShareUntil(null);
      setSharing("The link no longer works.");
      window.dispatchEvent(new Event("velvet:refresh"));
    } else setSharing("That didn't work. Try again.");
  }
  const ran = m.startedAt ? (now - new Date(m.startedAt).getTime()) / 1000 : 0;
  const spent = Math.max(m.spentUsd, (ran * m.usdPerHour) / 3600);
  return (
    <article className="mcard run">
      <header>
        <div>
          <Name m={m} />
          <span>
            {setupName(m)}
            {m.location ? `, in ${m.location}` : ""}
            {m.byAgent ? ". Started by an agent key" : ""}
          </span>
        </div>
        <em>Running</em>
      </header>
      <div className="meter3">
        <div>
          <Seg text={clock(ran)} color="#ffffff" />
          <span>running</span>
        </div>
        <div>
          <Seg text={`$${spent.toFixed(4)}`} color="#e6e619" />
          <span>charged so far at ${m.usdPerHour.toFixed(2)} an hour</span>
        </div>
        <div>
          <b>{left > 0 ? span(left) : "0"}</b>
          <span>of credit left at this rate</span>
        </div>
      </div>
      {load && !load.ready && (
        <div className="modelload" role="status">
          <b>
            Downloading {setupName(m)}
            {load.gotGb != null && load.sizeGb ? `: ${Math.min(load.gotGb, load.sizeGb).toFixed(1)} of ${load.sizeGb.toFixed(1)} GB` : load.gotGb ? `: ${load.gotGb.toFixed(1)} GB so far` : ""}
          </b>
          <i>
            <u style={{ width: `${load.gotGb != null && load.sizeGb ? Math.min(100, (load.gotGb / load.sizeGb) * 100) : 4}%` }} />
          </i>
          <span>The chat page is open already, but the model can't reply until this finishes. It appears in the model list by itself.</span>
        </div>
      )}
      {load?.ready && m.modelLoad && !m.modelLoad.ready && (
        <div className="modelload done" role="status">
          <b>{setupName(m)} is ready</b>
          <span>Pick it in the chat page. The first reply takes up to a minute while it loads onto the GPU.</span>
        </div>
      )}
      {gpu && (
        <div className="gpustats" aria-label="Live GPU stats">
          <div>
            <b>{gpu.use}%</b>
            <span>GPU use</span>
            <i style={{ width: `${gpu.use}%` }} />
          </div>
          <div>
            <b>
              {(gpu.memUsedMb / 1024).toFixed(1)} <small>of {Math.round(gpu.memTotalMb / 1024)} GB</small>
            </b>
            <span>GPU memory</span>
            <i style={{ width: `${Math.min(100, (gpu.memUsedMb / Math.max(1, gpu.memTotalMb)) * 100)}%` }} />
          </div>
          <div>
            <b>{gpu.tempC}°C</b>
            <span>temperature</span>
            <i className={gpu.tempC >= 80 ? "hot" : ""} style={{ width: `${Math.min(100, gpu.tempC)}%` }} />
          </div>
        </div>
      )}
      <p className="capline">
        {m.capAt ? `Stops itself ${m.capLabel ?? "at its limit"}, in about ${span(Math.max(1, (new Date(m.capAt).getTime() - now) / 1000))}.` : "No limit set. It runs until you stop it."}
        <span className="capset">
          <button className="link" onClick={() => limit(15)}>
            {m.capAt ? "Add 15 min" : "Stop in 15 min"}
          </button>
          <button className="link" onClick={() => limit(60)}>
            {m.capAt ? "Add 1 hour" : "Stop in 1 hour"}
          </button>
          {m.capAt && !m.byAgent && (
            <button className="link" onClick={() => limit(null)}>
              Remove limit
            </button>
          )}
        </span>
        {limiting && <i> {limiting}</i>}
      </p>
      <p className="capline">
        {m.idleMinutes
          ? m.idleFor != null
            ? `GPU idle for ${span(m.idleFor)}. Stops once that reaches ${m.idleMinutes} minutes.`
            : `Stops after its GPU sits idle for ${m.idleMinutes} minutes.${m.gpuUse != null ? ` GPU at ${m.gpuUse}% now.` : ""}`
          : "Idle stop is off."}
        <span className="capset">
          {[15, 30, 60].filter((x) => x !== m.idleMinutes).map((x) => (
            <button key={x} className="link" onClick={() => setIdle(x)}>
              {x === 60 ? "Idle 1 hour" : `Idle ${x} min`}
            </button>
          ))}
          {m.idleMinutes && (
            <button className="link" onClick={() => setIdle(null)}>
              Turn off
            </button>
          )}
        </span>
        {idling && <i> {idling}</i>}
      </p>
      {m.url && (
        <div className="use">
          {ssh ? (
            <code className="sshcmd">{sshCmd}</code>
          ) : (
            <a className="pill" href={m.url} target="_blank" rel="noreferrer">
              Open {setupName(m)}
            </a>
          )}
          <button
            className="pill ghost"
            onClick={() => navigator.clipboard.writeText(ssh ? sshCmd : m.url!).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1600)))}
          >
            {copied ? "Copied" : ssh ? "Copy command" : "Copy link"}
          </button>
          {!ssh && (
            <button className="pill ghost" aria-expanded={consoleOpen} onClick={() => setConsoleOpen((x) => !x)}>
              Console
            </button>
          )}
          {!ssh && (
            <button className="pill ghost" aria-expanded={shareOpen} onClick={() => setShareOpen((x) => !x)}>
              {shared ? "Sharing" : "Share"}
            </button>
          )}
          <button className="stop" disabled={busy} onClick={onStop}>
            Stop
          </button>
        </div>
      )}
      {consoleOpen && <Console m={m} />}
      {shareOpen && (
        <div className="sharebox">
          <p>Give someone a link to this machine. They don't need a wallet, and you can end it any time. You pay for the time as usual.</p>
          <div className="seg" role="group" aria-label="How long the link works">
            {([[60, "1 hour"], [1440, "1 day"], [null, "Until it stops"]] as const).map(([v, label]) => (
              <button key={label} aria-pressed={shareFor === v} onClick={() => setShareFor(v)}>
                {label}
              </button>
            ))}
          </div>
          {needsKey && (
            <label className="check">
              <input type="checkbox" checked={shareKey} onChange={(e) => setShareKey(e.target.checked)} />
              {m.setup === "desktop" ? "Show them the password" : "Show them the API key"}
            </label>
          )}
          <button className="pill" disabled={sharing === "Making a link."} onClick={share}>
            {shared ? "Update the link" : "Make the link"}
          </button>
        </div>
      )}
      {canSave && <WorkspaceRow m={m} />}
      {canSave && (
        <div className="saverow">
          <span>Save a folder before it stops</span>
          <input type="text" maxLength={200} aria-label="Folder to save" value={folder} onChange={(e) => setFolder(e.target.value)} />
          <button className="pill ghost" disabled={saving.startsWith("Packing")} onClick={save}>
            {saving.startsWith("Packing") ? "Saving" : "Save files"}
          </button>
          {saving && <i>{saving}</i>}
          {(m.saves ?? []).map((sv) => (
            <a key={sv.url} className="link" href={sv.url} target="_blank" rel="noreferrer">
              {sv.folder}, saved {new Date(sv.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
            </a>
          ))}
        </div>
      )}
      <ul className="tips">
        {m.recovered && <li>This is a replacement. The provider of the machine before it went down.</li>}
        {m.autoRecover && <li>If this provider goes down, Velvet starts a replacement on another one.</li>}
        {m.hfModel?.mode === "api" && (
          <li>
            {"Also reachable at"} <b>velvet.computer/api/v1</b> {"with any agent key from"} <a href="/pocket">Pocket</a>{`, model ${m.hfModel.repo}.`}
          </li>
        )}
        {(shared || sharing) && (
          <li>
            {shared ? (
              <>
                {"Share link:"} <b>{shared.replace("https://", "")}</b>{" "}
                {shareUntil ? (
                  <>
                    {"It works until"} <b>{new Date(shareUntil).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}</b>.
                  </>
                ) : (
                  "It works until the machine stops."
                )}
                {sharing === "Link copied." ? " Copied." : ""}{" "}
                <button className="link" onClick={() => navigator.clipboard.writeText(shared).then(() => setSharing("Link copied."))}>
                  Copy
                </button>{" "}
                <button className="link" onClick={unshare}>
                  Stop sharing
                </button>
              </>
            ) : (
              sharing
            )}
          </li>
        )}
        {m.access && !ssh && <li>{m.access}</li>}
        {ssh && <li>Paste that command into a terminal on the computer that holds your key.</li>}
        {m.setup === "jupyter" && <li>First thing to try: open a Terminal in Jupyter and run nvidia-smi to see your card.</li>}
        <li>{canSave ? "Files on the machine are deleted when it stops. Save a folder above, or download what you want to keep." : "Files on the machine are deleted when it stops. Download what you want to keep."}</li>
      </ul>
    </article>
  );
}

function Starting({ m, now, busy, onStop }: { m: Machine; now: number; busy: boolean; onStop: () => void }) {
  const [mounted] = useState(() => Date.now());
  const since = m.orderedAt ? new Date(m.orderedAt).getTime() : mounted;
  const waited = Math.max(0, (now - since) / 1000);
  const eta = SETUP_ETA[m.setup as SetupId];
  const loading = m.stage === "loading";
  const [accepting, setAccepting] = useState("");
  const [alt, setAlt] = useState<{ model: string; name: string; memoryGb: number; usdPerHour: number } | null>(null);
  // A card that gets no offer for a while: suggest one that's free now.
  useEffect(() => {
    if (loading || m.askUsdPerHour || waited < 100 || alt) return;
    fetch("/api/prices").then((r) => r.json()).then((d) => {
      const pick = (d.offers ?? []).filter((o: { model: string; available: number; memoryGb: number }) => o.model !== m.model && o.available > 0 && o.memoryGb >= (m.memoryGb ?? 0)).sort((a: { usdPerHour: number }, b: { usdPerHour: number }) => a.usdPerHour - b.usdPerHour)[0];
      if (pick) setAlt(pick);
    }).catch(() => {});
  }, [loading, m.askUsdPerHour, waited > 100]); // eslint-disable-line react-hooks/exhaustive-deps
  async function accept() {
    setAccepting("Taking that offer.");
    const r = await fetch("/api/machines", { method: "POST", body: JSON.stringify({ acceptPrice: m.id }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    setAccepting(r?.ok ? `Done. It starts at $${d.usdPerHour.toFixed(2)} an hour.` : (d?.error ?? "That didn't work. Try again."));
    if (r?.ok) window.dispatchEvent(new Event("velvet:refresh"));
  }
  const steps = [
    { label: "Order placed", done: true },
    { label: loading ? `Provider found${m.location ? ` in ${m.location}` : ""}` : "Finding a provider", done: loading, now: !loading },
    { label: `Loading ${setupName(m)}, usually ${eta?.text ?? "a few minutes"}`, done: false, now: loading },
    { label: "Ready", done: false },
  ];
  return (
    <article className="mcard wait">
      <header>
        <div>
          <Name m={m} />
          <span>
            {setupName(m)}. ${m.usdPerHour.toFixed(2)} an hour once it's up.
          </span>
        </div>
        <em className="off">Starting up</em>
      </header>
      <ol className="steps">
        {steps.map((s) => (
          <li key={s.label} className={s.done ? "done" : s.now ? "now" : ""}>
            <i>{s.done ? "✓" : s.now ? <span className="spin" /> : ""}</i>
            {s.label}
          </li>
        ))}
      </ol>
      {m.askUsdPerHour ? (
        <div className="nudge">
          <span>
            Providers want ${m.askUsdPerHour.toFixed(2)} an hour for this right now, a bit over the listed ${m.usdPerHour.toFixed(2)}. Take it, or keep waiting for one at the listed price.
          </span>
          <button className="pill" disabled={!!accepting && accepting.startsWith("Taking")} onClick={accept}>
            Rent at ${m.askUsdPerHour.toFixed(2)}
          </button>
          {accepting && <i>{accepting}</i>}
        </div>
      ) : alt ? (
        <div className="nudge">
          <span>
            No {title(m)} offers yet. {alt.name} is free right now at ${alt.usdPerHour.toFixed(2)} an hour.
          </span>
          <a className="pill" href={`/market?gpu=${encodeURIComponent(alt.model)}&gb=${alt.memoryGb}&setup=${encodeURIComponent(m.setup)}&count=${m.count}`} onClick={onStop}>
            Switch to {alt.name}
          </a>
        </div>
      ) : null}
      <div className="use">
        <span className="quiet">Waiting {span(waited)}. You aren't charged until it's up.</span>
        <button className="stop" disabled={busy} onClick={onStop}>
          Cancel
        </button>
      </div>
    </article>
  );
}

// The page where a customer's balance and rentals live.
// A terminal and the app's logs, right on the machine card. One command at a
// time; the folder you cd into carries over to the next command.
function Console({ m }: { m: Machine }) {
  const [tab, setTab] = useState<"term" | "logs">("term");
  const [cmd, setCmd] = useState("");
  const [cwd, setCwd] = useState("");
  const [lines, setLines] = useState<{ cmd: string; out: string; err?: string; code: number | null; cwd: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState<string[] | null>(null);
  const [logErr, setLogErr] = useState("");
  const box = useRef<HTMLPreElement>(null);
  useEffect(() => {
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [lines, logs, tab]);
  useEffect(() => {
    if (tab !== "logs") return;
    let on = true;
    const read = async () => {
      const r = await fetch("/api/machines", { method: "POST", body: JSON.stringify({ logs: m.id, tail: 300 }) }).catch(() => null);
      const d = await r?.json().catch(() => ({}));
      if (!on) return;
      if (r?.ok) {
        setLogs(d.lines ?? []);
        setLogErr("");
      } else setLogErr(d?.error ?? "The logs didn't load.");
    };
    void read();
    const t = setInterval(read, 5000);
    return () => {
      on = false;
      clearInterval(t);
    };
  }, [tab, m.id]);
  async function run() {
    const c = cmd.trim();
    if (!c || busy) return;
    if (c === "clear") return void (setLines([]), setCmd(""));
    setBusy(true);
    setCmd("");
    const r = await fetch("/api/machines", { method: "POST", body: JSON.stringify({ exec: m.id, cmd: c, cwd }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    const at = cwd || "~";
    if (r?.ok) {
      setLines((x) => [...x.slice(-60), { cmd: c, out: d.out ?? "", err: d.err || (d.timedOut ? "It ran past 30 seconds and was cut off. Start long jobs with nohup ... &" : ""), code: d.code, cwd: at }]);
      if (d.cwd) setCwd(d.cwd);
    } else setLines((x) => [...x, { cmd: c, out: "", err: d?.error ?? "The command didn't run.", code: 1, cwd: at }]);
    setBusy(false);
  }
  return (
    <div className="console">
      <div className="seg" role="tablist">
        <button role="tab" aria-pressed={tab === "term"} onClick={() => setTab("term")}>Terminal</button>
        <button role="tab" aria-pressed={tab === "logs"} onClick={() => setTab("logs")}>Logs</button>
      </div>
      {tab === "term" ? (
        <>
          <pre ref={box} className="conscreen">
            {lines.length ? lines.map((l, i) => (
              <span key={i}>
                <b>{`${l.cwd} $ ${l.cmd}`}</b>
                {"\n"}
                {l.out}
                {l.out && !l.out.endsWith("\n") ? "\n" : ""}
                {l.err ? <i>{l.err.endsWith("\n") ? l.err : `${l.err}\n`}</i> : null}
              </span>
            )) : "Run a command on this machine, like nvidia-smi or ls. Each one can take up to 30 seconds."}
          </pre>
          <div className="prompt">
            <span>{`${cwd || "~"} $`}</span>
            <input type="text" spellCheck={false} autoCapitalize="off" autoComplete="off" aria-label="Command" value={cmd} disabled={busy} onChange={(e) => setCmd(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void run()} />
            <button className="pill ghost" disabled={busy || !cmd.trim()} onClick={() => void run()}>{busy ? "Running" : "Run"}</button>
          </div>
        </>
      ) : (
        <pre ref={box} className="conscreen">{logErr || (logs === null ? "Loading logs." : logs.length ? logs.join("\n") : "Nothing printed yet.")}</pre>
      )}
    </div>
  );
}

// The machine's workspace: copied in at start, saved again when it stops.
// A machine without one can be kept as a new workspace.
function WorkspaceRow({ m }: { m: Machine }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState("");
  const ws = m.workspace;
  async function save() {
    setBusy("Packing the folder. Big workspaces take a minute.");
    const r = await fetch("/api/machines", { method: "POST", body: JSON.stringify({ saveWorkspace: m.id, ...(ws ? {} : { name: name.trim() }) }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    setBusy(r?.ok ? `Saved to ${d.workspace?.name}.` : d?.error ?? "That didn't save. Try again.");
    if (r?.ok) window.dispatchEvent(new Event("velvet:refresh"));
  }
  const state = !ws ? "" : ws.state === "copying" || ws.state === "pending" ? "is being copied in" : ws.state === "failed" ? "couldn't be copied in, so it won't be saved over" : "is on this machine";
  return (
    <div className="saverow wsrow">
      {ws ? (
        <>
          <span>{`Workspace ${ws.name} ${state}. It's saved again when the machine stops.`}</span>
          <button className="pill ghost" disabled={busy.startsWith("Packing") || ws.state !== "done"} onClick={save}>
            Save now
          </button>
        </>
      ) : (
        <>
          <span>Keep this machine's files as a workspace</span>
          <input type="text" maxLength={40} placeholder="Workspace name" aria-label="Workspace name" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="pill ghost" disabled={busy.startsWith("Packing") || !name.trim()} onClick={save}>
            Keep
          </button>
        </>
      )}
      {busy && <i>{busy}</i>}
    </div>
  );
}

// The last order, ready to start again at today's price.
type Offer = { model: string; memoryGb: number; usdPerHour: number; available: number };
function limitText(a: NonNullable<Machine["again"]>) {
  if (a.capMinutes) return `stops after ${a.capMinutes >= 120 ? `${Math.round(a.capMinutes / 6) / 10} hours` : `${a.capMinutes} minutes`}`;
  if (a.capUsd) return `stops at $${a.capUsd.toFixed(2)} spent`;
  return "no limit";
}
function Again({ m, holder, onStarted }: { m: Machine; holder: boolean; onStarted: () => void }) {
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [state, setState] = useState("");
  useEffect(() => {
    fetch("/api/prices").then((r) => r.json()).then((d) => setOffers(d.offers ?? [])).catch(() => setOffers([]));
  }, []);
  useEffect(() => setState(""), [m.id]);
  const sizes = (offers ?? []).filter((o) => o.model === m.model).sort((a, b) => a.usdPerHour - b.usdPerHour);
  const offer = sizes.length > 1 ? sizes.find((o) => o.memoryGb === m.memoryGb) : sizes[0];
  const list = offer ? offer.usdPerHour * m.count : null;
  const price = list == null ? null : holder ? Math.round(list * 0.8 * 10000) / 10000 : Math.round(list * 100) / 100;
  const out = offers && (!offer || offer.available < m.count);
  const a = m.again!;
  const what = a.hf ? a.hf.split("/").pop() : setupName(m);
  async function go() {
    setState("Starting.");
    try {
      const r = await fetch("/api/machines", { method: "POST", body: JSON.stringify({ again: m.id }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        setState("");
        onStarted();
      } else setState(d.error ?? "It didn't start. Try again.");
    } catch {
      setState("We couldn't reach the server. Try again.");
    }
  }
  return (
    <div className="again" id="again">
      <div>
        <h3>{`Rent ${title(m)} again`}</h3>
        <span>
          {`${what}, ${limitText(a)}${a.idleMinutes ? `, stops when idle for ${a.idleMinutes} minutes` : ""}.`}{" "}
          {out ? "None free right now." : price != null ? `${(price * 100) % 1 ? `$${price.toFixed(3)}` : `$${price.toFixed(2)}`} an hour now${holder ? ", with the holder price" : ""}.` : ""}
        </span>
        {state && state !== "Starting." && <i className="err">{state}</i>}
      </div>
      {out ? (
        <a className="pill ghost" href={againLink(m)}>
          Pick another GPU
        </a>
      ) : (
        <button className="pill" disabled={!offers || state === "Starting."} onClick={go}>
          {state === "Starting." ? "Starting" : "Rent again"}
        </button>
      )}
    </div>
  );
}

export function Machines({ view = "machines" }: { view?: "machines" | "spending" }) {
  const mine = view === "machines";
  const { address, connect, error, ready, acct, note, setNote, busy, setBusy, load, signIn } = useAccount();
  const [topup, setTopup] = useState<number | null>(null);
  useModal(() => setTopup(null), topup !== null);
  const [amount, setAmount] = useState(5);
  const [paying, setPaying] = useState(false);

  const machines = acct?.machines ?? [];
  const live = machines.filter((m) => m.status === "running" || m.status === "starting");
  const past = machines.filter((m) => m.status !== "running" && m.status !== "starting");
  // The rental offered again: one picked from the list or from quick jump, else the latest one that can be repeated.
  const [againId, setAgainId] = useState<string | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(location.search).get("again");
    if (q) setAgainId(q);
  }, []);
  const againM = past.find((m) => m.id === againId && m.again) ?? past.find((m) => m.again && m.spentUsd > 0) ?? null;
  // A machine card asks for fresh numbers after it changes something.
  useEffect(() => {
    const again = () => void load();
    window.addEventListener("velvet:refresh", again);
    return () => window.removeEventListener("velvet:refresh", again);
  }, [load]);
  const spent = useMemo(() => {
    const paid = machines.filter((m) => m.spentUsd > 0);
    const first = new Date(); first.setDate(1); first.setHours(0, 0, 0, 0);
    const by = new Map<string, number>();
    for (const m of paid) by.set(m.gpu, (by.get(m.gpu) ?? 0) + m.spentUsd);
    return {
      total: paid.reduce((n, m) => n + m.spentUsd, 0),
      count: paid.length,
      month: paid.filter((m) => m.startedAt && new Date(m.startedAt) >= first).reduce((n, m) => n + m.spentUsd, 0),
      top: [...by.entries()].sort((a, b) => b[1] - a[1])[0] ?? null,
      // What the same finished rentals would have cost billed by the hour, each rounded up to a full hour.
      saved: paid.filter((m) => m.startedAt && m.stoppedAt).reduce((n, m) => n + Math.max(0, byHour(m, (new Date(m.stoppedAt!).getTime() - new Date(m.startedAt!).getTime()) / 1000) - m.spentUsd), 0),
    };
  }, [machines]);
  const now = useNow(live.length > 0);

  // While a machine is starting, keep nudging it forward and refresh the list.
  const starting = live.filter((m) => m.status === "starting").map((m) => m.id).join(",");
  useEffect(() => {
    if (!starting) return;
    let on = true;
    const tick = async () => {
      for (const id of starting.split(",")) await fetch("/api/machines", { method: "POST", body: JSON.stringify({ advance: id }) }).catch(() => null);
      if (on) await load();
    };
    const t = setInterval(tick, 7000);
    tick();
    return () => {
      on = false;
      clearInterval(t);
    };
  }, [starting]);

  // Refresh a running machine's numbers from the server every half minute.
  const running = live.filter((m) => m.status === "running");
  useEffect(() => {
    if (!running.length) return;
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, [running.length]);

  // A machine with a limit stops on the server. Refresh right when it's due so the page shows it.
  const nextCap = running.map((m) => (m.capAt ? new Date(m.capAt).getTime() : Infinity)).reduce((a, b) => Math.min(a, b), Infinity);
  useEffect(() => {
    if (nextCap === Infinity) return;
    const t = setTimeout(load, Math.max(1000, nextCap - Date.now() + 1500));
    return () => clearTimeout(t);
  }, [nextCap]);

  async function stopMachine(id: string) {
    setBusy(true);
    const r = await fetch("/api/machines", { method: "POST", body: JSON.stringify({ stop: id }) });
    if (!r.ok) setNote((await r.json().catch(() => ({}))).error ?? "That machine couldn't be stopped.");
    await load();
    setBusy(false);
  }

  // Credit drains at the combined rate of everything running.
  const burn = running.reduce((n, m) => n + m.usdPerHour, 0);
  const spentLive = running.reduce((n, m) => n + Math.max(0, ((now - new Date(m.startedAt ?? now).getTime()) / 1000) * (m.usdPerHour / 3600) - m.spentUsd), 0);
  const credit = Math.max(0, (acct?.balanceUsd ?? 0) - spentLive);
  const left = burn > 0 ? (credit / burn) * 3600 : 0;

  // Low credit: under ten minutes left at the current rate. Shown on the page,
  // in the tab title, and as a notification when the customer has allowed them.
  const low = running.length > 0 && left > 0 && left < 600;
  const [canNotify, setCanNotify] = useState<"no" | "ask" | "on">("no");
  useEffect(() => {
    if (typeof Notification === "undefined") return;
    setCanNotify(Notification.permission === "granted" ? "on" : Notification.permission === "default" ? "ask" : "no");
  }, []);
  const warned = useRef(false);
  useEffect(() => {
    if (!low) {
      warned.current = false;
      if (document.title.startsWith("Low credit")) document.title = "My machines | Velvet";
      return;
    }
    document.title = "Low credit | Velvet";
    if (warned.current || canNotify !== "on") return;
    warned.current = true;
    try {
      new Notification("Velvet: credit is running low", { body: `About ${span(left)} left. Your machine stops when it runs out.`, icon: "/apple-icon.png" });
    } catch {
      /* some browsers only allow notifications from a service worker */
    }
  }, [low, canNotify]);
  const allowNotify = () => Notification.requestPermission().then((p) => setCanNotify(p === "granted" ? "on" : p === "default" ? "ask" : "no"));
  const quickAdd = (usd: number) => {
    setAmount(usd);
    setPaying(true);
  };

  if (paying && topup === null)
    return <PayModal amountUsd={amount} payer={acct?.wallet} onClose={() => setPaying(false)} onPaid={load} />;

  return (
    <section className="market">
      <div className="head">
        <div>
          <h2>{mine ? "My machines" : "Spending"}</h2>
          <p>{mine ? "Everything you're renting right now, with its link and a live meter." : "What you've spent on Velvet, and every rental you've finished."}</p>
        </div>
        {acct && (
          <div className="credit">
            <span>{acct?.team ? "Team budget left" : "Credit"}</span>
            <b>${credit.toFixed(credit < 10 ? 4 : 2)}</b>
            {!acct?.team && <button onClick={() => setTopup(amount)}>Add credit</button>}
          </div>
        )}
      </div>

      {note && <p className="err">{note}</p>}

      {mine && low && (
        <div className="lowbar" role="alert">
          <div>
            <b>About {span(left)} of credit left.</b>
            <span>Everything running stops when it reaches zero, and files on a stopped machine are deleted.</span>
          </div>
          <div className="lowbar-act">
            <button className="pill" onClick={() => quickAdd(1)}>
              Add $1
            </button>
            <button className="pill ghost" onClick={() => quickAdd(5)}>
              Add $5
            </button>
          </div>
        </div>
      )}

      {!address && !acct && ready && (
        <div className="empty">
          <h3>Connect your wallet</h3>
          <p>Your machines are tied to the wallet you paid with. Connect it to see them.</p>
          <button className="pill" onClick={connect}>
            Connect wallet
          </button>
          {error && <p className="err">{error}</p>}
        </div>
      )}

      {address && !acct && (
        <div className="empty">
          <h3>Sign in</h3>
          <p>Sign a short message to prove this wallet is yours. It costs nothing and moves no funds.</p>
          <button className="pill" disabled={busy} onClick={signIn}>
            {busy ? "Check your wallet" : `Sign in as ${short(address)}`}
          </button>
        </div>
      )}

      {mine && acct && againM && (
        <Again m={againM} holder={!!acct.holder?.on} onStarted={() => (setAgainId(null), load())} />
      )}

      {acct && (mine ? live.length === 0 && !againM : machines.length === 0) && (
        <div className="empty">
          <h3>{mine ? "Nothing running" : "No rentals yet"}</h3>
          <p>When you rent a GPU it shows up here with its link, a live meter, and a button to stop it.</p>
          <a className="pill" href="/market">
            Browse GPUs
          </a>
        </div>
      )}

      {mine && live.length > 0 && (
        <div className="mcards">
          {live.map((m) =>
            m.status === "running" ? (
              <Running key={m.id} m={m} now={now} left={left} busy={busy} canSave={acct?.canSave} onStop={() => stopMachine(m.id)} />
            ) : (
              <Starting key={m.id} m={m} now={now} busy={busy} onStop={() => stopMachine(m.id)} />
            ),
          )}
        </div>
      )}

      {mine && running.length > 0 && canNotify !== "no" && (
        <p className="quiet notifyline">
          {canNotify === "on" ? (
            "We'll send a notification when your credit runs low, as long as this tab is open."
          ) : (
            <>
              Want a heads-up before your credit runs out?{" "}
              <button className="link" onClick={allowNotify}>
                Turn on notifications
              </button>
            </>
          )}
        </p>
      )}

      {false && (
        <div className="empty slim">
          <p>Nothing is running right now.</p>
          <a className="pill" href="/market">
            Rent a GPU
          </a>
        </div>
      )}

      {!mine && spent.total > 0 && (
        <>
          <ul className="board small">
            <li>
              <span>All time</span>
              <b>${spent.total.toFixed(2)}</b>
              <em>
                across {spent.count} {spent.count === 1 ? "rental" : "rentals"}
              </em>
            </li>
            <li>
              <span>This month</span>
              <b>${spent.month.toFixed(2)}</b>
              <em>since the 1st</em>
            </li>
            <li>
              <span>Most used</span>
              <b>{spent.top?.[0] ?? "None"}</b>
              <em>{spent.top ? `$${spent.top[1].toFixed(2)} spent on it` : ""}</em>
            </li>
            {spent.saved >= 0.01 && (
              <li className="saved">
                <span>Kept by the second</span>
                <b>${spent.saved.toFixed(2)}</b>
                <em>what hourly billing would have added</em>
              </li>
            )}
          </ul>
          <Insights rentals={machines} now={now} />
          <p className="quiet" style={{ marginTop: 12 }}>
            <button className="link" onClick={() => saveCsv(machines)}>
              Download every rental as a spreadsheet file
            </button>
          </p>
        </>
      )}

      {!mine && past.length > 0 && (
        <>
          <h3 className="sub">Every rental</h3>
          <ul className="past">
            {past.map((m) => {
              const secs = m.startedAt && m.stoppedAt ? (new Date(m.stoppedAt).getTime() - new Date(m.startedAt).getTime()) / 1000 : 0;
              const charged = m.spentUsd > 0;
              return (
                <li key={m.id}>
                  <div>
                    <b>{title(m)}</b>
                    <span>
                      {setupName(m)}.{" "}
                      {charged ? <>Ran {span(secs)}, charged ${m.spentUsd.toFixed(4)}. By the hour it would have been ${byHour(m, secs).toFixed(2)}. {m.note}</> : m.note ?? "Stopped before it started. Not charged."}
                    </span>
                  </div>
                  <em className={charged ? "done" : "off"}>{charged ? "Finished" : "Cancelled, not charged"}</em>
                  <span className="pastact">
                    {(m.saves ?? []).slice(0, 2).map((sv) => (
                      <a key={sv.url} className="link" href={sv.url} target="_blank" rel="noreferrer">
                        Saved files
                      </a>
                    ))}
                    {m.again && mine ? (
                      <button className="link" onClick={() => (setAgainId(m.id), document.getElementById("again")?.scrollIntoView({ behavior: "smooth", block: "center" }))}>
                        Rent again
                      </button>
                    ) : m.model ? (
                      <a className="link" href={m.again ? `/machines?again=${m.id}` : againLink(m)}>
                        Rent again
                      </a>
                    ) : null}
                    {charged && (
                      <>
                        <button className="link" onClick={() => shareCard(m, secs)}>
                          Save receipt
                        </button>
                        <a className="link" href={postLink(m, secs)} target="_blank" rel="noreferrer">
                          Post it
                        </a>
                      </>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {topup !== null && (
        <div className="veil" role="dialog" aria-modal="true" aria-label="Add credit" onClick={(e) => e.target === e.currentTarget && setTopup(null)}>
          <div className="box modal">
            <div className="box-head">
              <h2>Add credit</h2>
            </div>
            <div className="body">
              <p>Credit works on any GPU and is spent by the second. What you don't use stays in your account.</p>
              <div className="opts">
                {TOPUPS.map((b) => (
                  <button key={b} aria-pressed={amount === b} onClick={() => setAmount(b)}>
                    ${b}
                  </button>
                ))}
                <input
                  type="number"
                  min={1}
                  max={5000}
                  placeholder="Other"
                  aria-label="A different amount in dollars"
                  value={TOPUPS.includes(amount) ? "" : amount}
                  onChange={(e) => setAmount(Math.min(5000, Math.max(0, Math.round(Number(e.target.value) || 0))))}
                />
              </div>
              <button className="btn" style={{ marginTop: 16 }} disabled={amount <= 0} onClick={() => (setTopup(null), setPaying(true))}>
                Add ${amount.toFixed(2)} in USDG
              </button>
              <button className="ghost" onClick={() => setTopup(null)}>
                Not now
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
