import { Mark } from "./Smile";
import { WalletButton } from "./Wallet";

// Shared page frame: the menu bar and the footer, the same on every page.
const LINKS: [string, string][] = [
  ["/market", "Marketplace"],
  ["/machines", "My machines"],
  ["/#how", "How it works"],
  ["/#vram", "vRAM"],
  ["/agents", "Agents"],
];

export function Header() {
  return (
    <header className="lp-top">
      <a href="/" className="lp-brand" aria-label="Velvet home">
        <Mark />
      </a>
      <nav>
        {LINKS.map(([href, label]) => (
          <a key={href} href={href}>
            {label}
          </a>
        ))}
      </nav>
      <WalletButton />
      <details className="menu">
        <summary aria-label="Menu">
          <i />
          <i />
          <i />
        </summary>
        <div>
          {LINKS.map(([href, label]) => (
            <a key={href} href={href}>
              {label}
            </a>
          ))}
          <a href="/#faq">Questions</a>
        </div>
      </details>
    </header>
  );
}

export function Footer() {
  return (
    <div className="lp-in">
      <div className="lp-foot">
        <span>Velvet. Built on Robinhood Chain.</span>
      </div>
    </div>
  );
}

// The frame for every page that isn't the landing page.
export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="lp ap">
      <Header />
      <div className="ap-body">{children}</div>
      <Footer />
    </main>
  );
}
