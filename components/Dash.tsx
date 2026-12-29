"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Seg, TOPUPS } from "./Machines";
import { PayModal } from "./PayModal";
import { GiftModal } from "./Gift";
import { getTeam, installTeamFetch, setTeam } from "./team";

installTeamFetch();
type Team = { id: string; owner: string; name: string; leftUsd: number };
import { earnOpen } from "@/lib/earn";
import { InstallHelp, useAppInstall } from "./AppInstall";
import { useTelegram } from "./Telegram";
import { usePings } from "./Pings";
import { Quick } from "./Quick";
import { useAccount, useModal, WalletButton, type Machine } from "./Wallet";

// Small line icons for the side panel.
const ICONS: Record<string, React.ReactNode> = {
  rent: (<><rect x="3" y="5" width="18" height="13" rx="3" /><path d="M8 21h8" /></>),
  machines: (<><rect x="3" y="4" width="18" height="7" rx="2" /><rect x="3" y="13" width="18" height="7" rx="2" /><path d="M7 7.5h.01M7 16.5h.01" /></>),
  orders: (<><path d="M5 6h14M5 12h14M5 18h9" /><path d="M17 16l2 2 3-4" /></>),
  schedules: (<><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4M12 13v3l2 1" /></>),
  secrets: (<><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>),
  workspaces: (<><path d="M3 7l9-4 9 4-9 4z" /><path d="M3 12l9 4 9-4M3 17l9 4 9-4" /></>),
  pocket: (<><path d="M4 8h16v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" /><path d="M8 8V6a4 4 0 0 1 8 0v2" /></>),
  spending: <path d="M4 19V5M4 19h16M8 15v-4M12 15V8M16 15v-6" />,
  vram: (<><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></>),
  earn: (<><path d="M4 18l5-6 4 3 7-9" /><path d="M15 6h5v5" /></>),
  agents: <path d="M8 9l-4 3 4 3M16 9l4 3-4 3M13 6l-2 12" />,
  docs: (<><path d="M6 4h9l4 4v12H6z" /><path d="M14 4v5h5M9 13h7M9 17h5" /></>),
  status: <path d="M3 12h4l2-6 4 12 2-6h6" />,
  vvet: (<><circle cx="12" cy="12" r="8" /><path d="M9 9l3 6 3-6" /></>),
  search: (<><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>),
  app: (<><rect x="6" y="3" width="12" height="18" rx="2.5" /><path d="M12 8v6M9.5 11.5L12 14l2.5-2.5" /></>),
  tg: (<><path d="M21 4 3 11l6 2 2 6 3-4 5 4z" /><path d="m9 13 8-6" /></>),
  bell: (<><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20a2 2 0 0 0 4 0" /></>),
};
function Icon({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

const MAIN: [string, string, string][] = [
  ["/market", "Rent a GPU", "rent"],
  ["/machines", "My machines", "machines"],
  ["/orders", "Orders", "orders"],
  ["/schedules", "Schedules", "schedules"],
  ["/workspaces", "Workspaces", "workspaces"],
  ["/pocket", "Pocket", "pocket"],
  ["/spending", "Spending", "spending"],
  ["/vram", "vRAM", "vram"],
  // vEarn shows up once its contract address is set
  ...(earnOpen() ? ([["/earn", "vEarn", "earn"]] as [string, string, string][]) : []),
];
const MORE: [string, string, string][] = [
  ["/agents", "Agents", "agents"],
  ["/secrets", "Secrets", "secrets"],
  ["/docs", "Docs", "docs"],
  ["/status", "Status", "status"],
  ["/vvet", "$VVET", "vvet"],
];

const PAGES: [string, string][] = [...MAIN, ...MORE].map(([h, l]) => [h, l] as [string, string]).concat([["/", "Home"], ["/changelog", "Changelog"]]);

const span = (s: number) => (s >= 5400 ? `${Math.round(s / 3600)} hours` : s >= 90 ? `${Math.round(s / 60)} minutes` : "under a minute");
const pad = (n: number) => String(Math.floor(n)).padStart(2, "0");
const hms = (s: number) => `${pad(s / 3600)}:${pad((s % 3600) / 60)}:${pad(s % 60)}`;
const ms = (s: number) => (s >= 3600 ? `${Math.floor(s / 3600)}:${pad((s % 3600) / 60)}:${pad(s % 60)}` : `${pad(s / 60)}:${pad(s % 60)}`);
const whatRuns = (m: Machine) => (m.hfModel ? (m.hfModel.repo.split("/").pop() ?? "").replace(/-GGUF$/i, "") : ({ jupyter: "Jupyter notebook", desktop: "Browser desktop", comfyui: "ComfyUI", "ubuntu-ssh": "Ubuntu with SSH", chat: "Open WebUI chat", custom: "Your Docker image" } as Record<string, string>)[m.setup] ?? "");

// The frame of the app: a side panel on the left, and what is running on the right.
export function Dash({ children, footer }: { children: React.ReactNode; footer: React.ReactNode }) {
  const path = usePathname();
  const { acct, load } = useAccount();
  const [now, setNow] = useState(() => Date.now());
  // Add credit opens here, on whatever page you're on.
  const [topup, setTopup] = useState(false);
  const [amount, setAmount] = useState(5);
  const [paying, setPaying] = useState(false);
  const [gift, setGift] = useState(false);
  const [teams, setTeams] = useState<Team[]>([]);
  const [team, pickTeam] = useState<string | null>(null);
  useEffect(() => {
    pickTeam(getTeam());
    fetch("/api/teams", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d) => {
      const list: Team[] = d?.teams ?? [];
      setTeams(list);
      // a team that was removed falls back to the wallet's own credit
      if (getTeam() && !list.some((t) => t.id === getTeam())) (setTeam(null), pickTeam(null), void load());
    }).catch(() => {});
  }, [acct?.wallet, load]);
  const inTeam = !!team && teams.some((t) => t.id === team);
  useModal(() => setTopup(false), topup);
  const pings = usePings(acct);
  const tg = useTelegram(acct);
  const app = useAppInstall();
  const [note, setNote] = useState("");
  const [mac, setMac] = useState(false);
  useEffect(() => {
    setMac(/Mac|iPhone|iPad/.test(navigator.platform));
    const n = (e: Event) => (setNote((e as CustomEvent).detail), setTimeout(() => setNote(""), 6000));
    window.addEventListener("velvet:note", n);
    return () => window.removeEventListener("velvet:note", n);
  }, []);
  const quick = () => window.dispatchEvent(new Event("velvet:quick"));

  // Opening any page also nudges the billing sweep, as the old menu did.
  useEffect(() => {
    fetch("/api/sweep").catch(() => null);
  }, []);
  useEffect(() => {
    const a = setInterval(() => setNow(Date.now()), 1000);
    const b = setInterval(() => void load(), 20_000);
    return () => (clearInterval(a), clearInterval(b));
  }, []);

  const running = acct?.machines.filter((m) => m.status === "running") ?? [];
  const m = running[0];
  const showRail = !!m && path !== "/machines";
  const ran = m?.startedAt ? Math.max(0, (now - new Date(m.startedAt).getTime()) / 1000) : 0;
  const cost = m ? (ran * m.usdPerHour) / 3600 : 0;
  const capLeft = m?.capAt ? Math.max(0, (new Date(m.capAt).getTime() - now) / 1000) : null;
  const load2 = m?.modelLoad && !m.modelLoad.ready ? m.modelLoad : null;

  const link = ([href, label, icon]: [string, string, string]) => (
    <a key={href} href={href} aria-current={href === path ? "page" : undefined}>
      <Icon name={icon} />
      {label}
      {href === "/machines" && running.length > 0 && (
        <em>
          <i className="dot" />
          {running.length}
        </em>
      )}
      {icon === "vram" && <em className="soon">Soon</em>}
    </a>
  );

  return (
    <main className={`lp ap dk dash${showRail ? " with-rail" : ""}`}>
      <aside className="dash-side">
        <a href="/" className="dash-brand" aria-label="Velvet home">
          <i />
          Velvet
        </a>
        <button className="dash-find" onClick={quick}>
          <Icon name="search" />
          Quick jump
          <kbd>{mac ? "⌘K" : "Ctrl K"}</kbd>
        </button>
        <nav>
          {MAIN.map(link)}
          <hr />
          {MORE.map(link)}
        </nav>
        {app.can && (
          <button className="dash-bell dash-app" onClick={() => void app.install()}>
            <Icon name="app" />
            Install the app
          </button>
        )}
        {pings.supported && (
          <button className="dash-bell" aria-pressed={pings.on} onClick={() => void pings.toggle()}>
            <Icon name="bell" />
            {pings.on ? "Alerts on" : "Alerts off"}
            <i />
          </button>
        )}
        {tg.on && (
          <button className="dash-bell dash-tg" aria-pressed={tg.linked} title={tg.linked && tg.name ? `Connected to ${tg.name}` : undefined} onClick={() => void tg.toggle()}>
            <Icon name="tg" />
            {tg.linked ? "Telegram on" : tg.waiting ? "Opening Telegram" : "Telegram off"}
            <i />
          </button>
        )}
        {note && <p className="dash-note">{note}</p>}
        <div className="dash-credit">
          {acct ? (
            <>
              {teams.length > 0 && (
                <select className="dash-team" aria-label="Pay from" value={inTeam ? team! : ""} onChange={(e) => (setTeam(e.target.value || null), pickTeam(e.target.value || null), void load())}>
                  <option value="">My credit</option>
                  {teams.map((t) => (
                    <option key={t.id} value={t.id}>
                      Team {t.owner.slice(0, 6)}…{t.owner.slice(-4)}
                    </option>
                  ))}
                </select>
              )}
              <span>{inTeam ? "Team budget left" : "Credit"}</span>
              <b>${acct.balanceUsd.toFixed(2)}</b>
              <span>{acct.creditSecondsLeft != null && running.length ? `About ${span(acct.creditSecondsLeft)} left at this rate` : "Billed by the second, no minimum"}</span>
              {!inTeam && <div className="dash-credit-acts">
                <button className="pill" onClick={() => setTopup(true)}>
                  Add credit
                </button>
                <button className="pill ghost" disabled={acct.balanceUsd < 1} title={acct.balanceUsd < 1 ? "Gifts start at $1" : undefined} onClick={() => setGift(true)}>
                  Send
                </button>
              </div>}
            </>
          ) : (
            <>
              <span>Your wallet is your account</span>
              <b>Sign in</b>
              <span>Connect a wallet to see your credit and machines.</span>
            </>
          )}
        </div>
        <div className="dash-wallet">
          <WalletButton />
        </div>
      </aside>

      <header className="dash-top">
        <a href="/" className="dash-brand" aria-label="Velvet home">
          <i />
          Velvet
        </a>
        <span className="dash-top-do">
          {app.can && (
            <button aria-label="Install the app" onClick={() => void app.install()}>
              <Icon name="app" />
            </button>
          )}
          <button aria-label="Quick jump" onClick={quick}>
            <Icon name="search" />
          </button>
          {pings.supported && (
            <button aria-label={pings.on ? "Turn alerts off" : "Turn alerts on"} aria-pressed={pings.on} onClick={() => void pings.toggle()}>
              <Icon name="bell" />
            </button>
          )}
          <WalletButton />
        </span>
      </header>

      <div className="dash-main">
        <div className="ap-body">{children}</div>
        {footer}
      </div>

      {showRail && m && (
        <aside className="dash-rail">
          <div className="dash-run">
            <h3>
              {m.gpu}
              <em>
                <i className="dot" />
                Running
              </em>
            </h3>
            <small>
              {whatRuns(m)}
              {m.location ? `${whatRuns(m) ? ", in " : "In "}${m.location}` : ""}
            </small>
            <div className="tile big">
              <Seg text={hms(ran)} color="#ffffff" />
              <span>running</span>
            </div>
            <div className="two">
              <div className="tile">
                <Seg text={`$${cost.toFixed(3)}`} color="#e6e619" />
                <span>charged</span>
              </div>
              <div className="tile">
                {capLeft != null ? <Seg text={ms(capLeft)} color="#19e0e6" /> : <b>No limit</b>}
                <span>{capLeft != null ? "until its limit" : "set one on the machine"}</span>
              </div>
            </div>
            {load2 && (
              <>
                <div className="bar">
                  <i style={{ width: `${load2.gotGb != null && load2.sizeGb ? Math.min(100, (load2.gotGb / load2.sizeGb) * 100) : 4}%` }} />
                </div>
                <small>Downloading the model{load2.gotGb != null && load2.sizeGb ? `: ${Math.min(load2.gotGb, load2.sizeGb).toFixed(1)} of ${load2.sizeGb.toFixed(1)} GB` : ""}</small>
              </>
            )}
            {m.url && (
              <a className="pill" href={m.url} target="_blank" rel="noreferrer">
                Open
              </a>
            )}
            <a className="pill ghost" href="/machines">
              Manage
            </a>
          </div>
          {running.length > 1 && (
            <a className="dash-more" href="/machines">
              {running.length - 1} more running
            </a>
          )}
        </aside>
      )}

      {(topup || paying) && (
        <div className="dash-modal">
          {paying ? (
            <PayModal amountUsd={amount} payer={acct?.wallet} onClose={() => setPaying(false)} onPaid={() => void load()} />
          ) : (
            <div className="veil" role="dialog" aria-modal="true" aria-label="Add credit" onClick={(e) => e.target === e.currentTarget && setTopup(false)}>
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
                    <input type="number" min={1} max={5000} placeholder="Other" aria-label="A different amount in dollars" value={TOPUPS.includes(amount) ? "" : amount} onChange={(e) => setAmount(Math.min(5000, Math.max(0, Math.round(Number(e.target.value) || 0))))} />
                  </div>
                  <button className="btn" style={{ marginTop: 16 }} disabled={amount <= 0} onClick={() => (setTopup(false), setPaying(true))}>
                    Add ${amount.toFixed(2)} in USDG
                  </button>
                  <button className="ghost" onClick={() => setTopup(false)}>
                    Not now
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {gift && acct && (
        <div className="dash-modal">
          <GiftModal balanceUsd={acct.balanceUsd} running={running.length} onClose={() => setGift(false)} onSent={() => void load()} />
        </div>
      )}

      {app.help && <InstallHelp ios={app.ios} onClose={app.closeHelp} />}
      <Quick acct={acct} pages={PAGES} alerts={pings.on} onTopup={() => setTopup(true)} onAlerts={() => void pings.toggle()} telegram={tg.on ? { linked: tg.linked, toggle: () => void tg.toggle() } : null} />

      <nav className="dash-bar" aria-label="Main">
        {[MAIN[0], MAIN[1], MAIN[3], MAIN[4]].map(([href, label, icon]) => (
          <a key={href} href={href} aria-current={href === path ? "page" : undefined}>
            <Icon name={icon} />
            {label}
          </a>
        ))}
      </nav>
    </main>
  );
}
