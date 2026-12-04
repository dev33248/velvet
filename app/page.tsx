import "./landing.css";
import { Meter, NowShowing } from "@/components/Landing";
import { VramCalc } from "@/components/Live";
import { Notify } from "@/components/Notify";
import { Smile } from "@/components/Smile";
import { WalletButton } from "@/components/Wallet";

const PAY_CONTRACT = "0xf4a941fe1d6329ae0789076e6a0bcf8f25cce9b5";
const FIRST_PAYMENT = "0x048e459db78a50e1a21add68210ab04eba28a4213cd3d185d6fbe1f4cb08cfce";
const EXPLORER = "https://robin.etherscan.io";
const BARS = ["grey", "yellow", "cyan", "green", "magenta", "red", "blue"];

const STEPS = [
  ["Add credit", "Connect a wallet and add any amount of USDG. A dollar is enough to try it."],
  ["Start", "Pick a GPU and what should be on it. A provider takes the order and loads it. Nothing is charged while it starts."],
  ["Open", "Open the link and you're in, with the card attached. Press Stop when you're done and keep the credit you didn't use."],
];

const FACTS = [
  ["Payments go onchain", "Your USDG goes through one public contract on Robinhood Chain. Anyone can read it."],
  ["The clock is honest", "It starts when your machine answers and stops when you press Stop."],
  ["Nothing to sign up for", "A wallet signature signs you in. No form, no email, no sales call."],
  ["No GPU, no charge", "If no provider offers the card, the order cancels by itself and you pay nothing."],
];

const VRAM_STEPS = [
  ["Deposit", "Put in USDG. It goes into a lending vault and stays yours. Take it out whenever you want."],
  ["Earn", "Your deposit earns interest. Keep that interest as vRAM and every $1 becomes 1.2 vRAM, or withdraw it as cash at 1 to 1."],
  ["Compute", "Spend vRAM on any GPU in the marketplace. 1 vRAM is $1 of GPU time."],
];

const FAQ = [
  ["What do I get when I rent?", "A whole GPU on a machine that's already set up. Today that's a Jupyter notebook with PyTorch and the GPU attached, or a full Linux desktop in your browser."],
  ["How do I connect to it?", "When the machine is up, My machines shows an Open button and a link. The link signs you in, so keep it to yourself."],
  ["How am I charged?", "By the second, with no minimum. You add credit in USDG, the machine draws it down while it runs, and you can stop whenever you like. A minute on an RTX 3090 costs about a third of a cent."],
  ["What if the machine doesn't start?", "If no provider offers the GPU within three minutes, or it doesn't come up in time, the order cancels by itself and you aren't charged."],
  ["What happens to unused credit?", "It stays in your account for next time. Withdrawing credit back to your wallet isn't available yet."],
  ["What happens to my files when I stop?", "They're deleted with the machine. Save or download your work before you stop, or before your credit runs out."],
  ["Which wallet and chain do I need?", "Any Ethereum wallet on Robinhood Chain, with USDG to pay and a little ETH for the network fee."],
  ["What is vRAM, and is it live?", "vRAM is Velvet's compute credit, where the interest on a USDG deposit pays for GPU time. It isn't live yet. Renting with USDG comes first, then stock payments, then vRAM."],
];

export default function Home() {
  return (
    <main className="lp">
      <header className="lp-top">
        <a href="/" className="lp-brand" aria-label="Velvet home">
          <Smile />
          <span>Velvet</span>
        </a>
        <nav>
          <a href="/market">Marketplace</a>
          <a href="/machines">My machines</a>
          <a href="#how">How it works</a>
          <a href="#vram">vRAM</a>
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
            <a href="#how">How it works</a>
            <a href="#vram">vRAM</a>
            <a href="#faq">Questions</a>
          </div>
        </details>
      </header>

      <div className="lp-hero">
        <div className="lp-curtain" aria-hidden="true">
          {BARS.map((b) => (
            <i key={b} className={b} />
          ))}
        </div>
        <div className="lp-in lp-hero-grid">
          <div>
            <h1>
              GPUs by
              <br />
              the second.
            </h1>
            <p>Rent a real GPU on Robinhood Chain and pay only while it runs. Add a dollar of USDG, press start, and you're in a notebook with the card attached.</p>
            <div className="lp-cta">
              <a className="lp-btn" href="/market">
                Rent a GPU
              </a>
              <a className="lp-btn quiet" href="#how">
                How it works
              </a>
            </div>
          </div>
          <Meter />
        </div>
      </div>

      <div className="lp-in">
        <section id="how" className="lp-sec">
          <h2>Three steps, then you're on a GPU.</h2>
          <ol className="lp-steps">
            {STEPS.map(([t, d]) => (
              <li key={t}>
                <h3>{t}</h3>
                <p>{d}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="lp-sec lp-split">
          <div>
            <h2>It already ran.</h2>
            <p className="lp-lede">The first rental on Velvet was on 4 December 2026. This is its ticket, and the payment is public.</p>
            <ul className="lp-facts">
              {FACTS.map(([t, d]) => (
                <li key={t}>
                  <h3>{t}</h3>
                  <p>{d}</p>
                </li>
              ))}
            </ul>
          </div>
          <div className="lp-ticket">
            <div className="stub">
              <span>Admit one</span>
              <b>RTX 3090</b>
              <span>24 GB, Jupyter notebook</span>
            </div>
            <dl>
              <dt>Paid</dt>
              <dd>$1.00 in USDG</dd>
              <dt>Ran for</dt>
              <dd>68 seconds</dd>
              <dt>Charged</dt>
              <dd>$0.0038</dd>
              <dt>Left over</dt>
              <dd>$0.9962 of credit</dd>
            </dl>
            <a href={`${EXPLORER}/tx/${FIRST_PAYMENT}`} target="_blank" rel="noreferrer">
              See the payment onchain
            </a>
          </div>
        </section>

        <section className="lp-sec">
          <div className="lp-headrow">
            <h2>On the market now.</h2>
            <a className="lp-btn quiet" href="/market">
              See every GPU
            </a>
          </div>
          <NowShowing />
          <p className="lp-quiet">Prices follow the market and update every couple of minutes. You pay in USDG today. NVDA and AMD stock tokens are next.</p>
        </section>

        <section id="vram" className="lp-sec">
          <h2>Next, your yield pays the bill.</h2>
          <p className="lp-lede">vRAM isn't live yet. It will turn the interest on your USDG into GPU time, so you keep your dollars and what they earn runs the machine.</p>
          <ol className="lp-steps">
            {VRAM_STEPS.map(([t, d]) => (
              <li key={t}>
                <h3>{t}</h3>
                <p>{d}</p>
              </li>
            ))}
          </ol>
          <div className="lp-paper">
            <div className="box hero-calc calc-wide">
              <div className="box-head">
                <h2>Your USDG, in GPU hours</h2>
                <span className="tag">Example</span>
              </div>
              <VramCalc />
            </div>
          </div>
          <div className="lp-notify">
            <h3>Want in when vRAM opens?</h3>
            <Notify />
          </div>
        </section>

        <section id="faq" className="lp-sec lp-faq">
          <h2>Questions.</h2>
          <div>
            {FAQ.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>

        <div className="lp-foot">
          <span>Velvet. Built on Robinhood Chain. GPUs supplied through Akash.</span>
          <span>
            Payment contract{" "}
            <a href={`${EXPLORER}/address/${PAY_CONTRACT}`} target="_blank" rel="noreferrer">
              {PAY_CONTRACT.slice(0, 8)}…{PAY_CONTRACT.slice(-6)}
            </a>
          </span>
          <span>vRAM figures are examples, not promises.</span>
        </div>
      </div>
      <div className="lp-hem" aria-hidden="true">
        {BARS.map((b) => (
          <i key={b} className={b} />
        ))}
      </div>
    </main>
  );
}
