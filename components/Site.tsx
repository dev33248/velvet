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

export function Header() {
  return (
    <header className="top">
      <a href="/" className="brand" aria-label="Velvet home">
        <Smile />
      </a>
      <nav>
        <a href="/market">Marketplace</a>
        <a href="/machines">My machines</a>
        <a href="/#how">How it works</a>
        <a href="/#vram">vRAM</a>
        <a href="/#faq">FAQ</a>
      </nav>
      <WalletButton />
      <details className="menu">
        <summary aria-label="Menu">
          <i />
          <i />
          <i />
        </summary>
        <div>
          <a href="/market">Marketplace</a>
          <a href="/machines">My machines</a>
          <a href="/#how">How it works</a>
          <a href="/#vram">vRAM</a>
          <a href="/#faq">FAQ</a>
        </div>
      </details>
    </header>
  );
}

export function Footer() {
  return (
    <footer>
      <span>Velvet. Built on Robinhood Chain. GPUs supplied through Akash.</span>
      <span className="links">
        <a href="/market">Marketplace</a>
        <a href="/machines">My machines</a>
        <a href="/#vram">vRAM</a>
        <a href="/#faq">FAQ</a>
      </span>
      <span>vRAM isn't live yet. Its figures are examples, not promises.</span>
    </footer>
  );
}
