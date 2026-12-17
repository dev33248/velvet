import { Nav, PhoneMenu } from "./Nav";
import { VVET } from "@/lib/token";
import { Lang } from "./Lang";
import { Mark } from "./Smile";
import { WalletButton } from "./Wallet";

// Shared page frame: the menu bar and the footer, the same on every page.
export function Header() {
  return (
    <header className="lp-top">
      <a href="/" className="lp-brand" aria-label="Velvet home">
        <Mark />
      </a>
      <Nav />
      <WalletButton />
      <PhoneMenu />
    </header>
  );
}

export function Footer() {
  return (
    <div className="lp-in">
      <footer className="lp-foot">
        <span>Velvet. Built on Robinhood Chain.</span>
        <span className="lp-foot-links">
          <a href="/market">Marketplace</a>
          <a href="/machines">My machines</a>
          <a href="/agents">Agents</a>
          <a href="/docs">Docs</a>
          <a href="/vvet">$VVET</a>
          <a href="/live">Live</a>
          <a href="/status">Status</a>
          <a href="/#faq">Questions</a>
          <a href="/changelog">Changelog</a>
          <a href="https://github.com/dev33248/velvet">Source</a>
          <a href={VVET.telegram} target="_blank" rel="noreferrer">
            Telegram
          </a>
          <Lang />
        </span>
        <span className="lp-foot-token">
          The only $VVET contract, on Robinhood Chain: <code data-keep>{VVET.address}</code>
          <a href={VVET.pons} target="_blank" rel="noreferrer">
            Buy on Pons
          </a>
          <a href={VVET.chart} target="_blank" rel="noreferrer">
            Chart
          </a>
        </span>
      </footer>
    </div>
  );
}

// The frame for every page that isn't the landing page.
export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="lp ap dk">
      <Header />
      <div className="ap-body">{children}</div>
      <Footer />
    </main>
  );
}
