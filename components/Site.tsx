import { Smile } from "./Smile";
import { WalletButton } from "./Wallet";

// Shared page frame: the TV background, the menu bar and the footer.
export function Backdrop() {
  return (
    <>
      <div className="tv-bg" aria-hidden="true" />
      <div className="tv-fx" aria-hidden="true" />
    </>
  );
}

export function Header({ cta = "Browse GPUs", href = "/market" }: { cta?: string; href?: string }) {
  return (
    <header className="top">
      <a href="/" className="brand" aria-label="Velvet home">
        <Smile />
        <b>velvet</b>
      </a>
      <nav>
        <a href="/market">Marketplace</a>
        <a href="/#vram">vRAM</a>
        <a href="/machines">My machines</a>
        <a href="/#faq">FAQ</a>
      </nav>
      <WalletButton />
      <a className="pill" href={href}>
        {cta}
      </a>
    </header>
  );
}

export function Footer() {
  return (
    <footer>
      <span>Velvet. Built on Robinhood Chain.</span>
      <span>GPUs supplied through Akash. vRAM figures are examples, not promises.</span>
    </footer>
  );
}
