import { Channels } from "@/components/Channels";
import { PriceStrip, Stats, VramCalc } from "@/components/Live";
import { Notify } from "@/components/Notify";
import { Backdrop, Footer, Header } from "@/components/Site";
import { TvStage } from "@/components/Stage";

const PAY_CONTRACT = "0xf4a941fe1d6329ae0789076e6a0bcf8f25cce9b5";
const FIRST_PAYMENT = "0x048e459db78a50e1a21add68210ab04eba28a4213cd3d185d6fbe1f4cb08cfce";
const EXPLORER = "https://robin.etherscan.io";

const RENT_STEPS = [
  ["Add credit", "Connect a wallet and add any amount of USDG. $1 is enough to try it."],
  ["Start", "Pick a GPU and a setup. A provider takes the order and loads it. You aren't charged while it starts."],
  ["Open", "Open the link and you're in, with the GPU attached. Press Stop when you're done and keep the credit you didn't use."],
];

const TRUST = [
  ["Payments go onchain", "Your USDG goes through one public contract on Robinhood Chain. Anyone can read it."],
  ["Seconds, not hours", "The clock starts when your machine answers and stops when you press Stop."],
  ["Real GPUs", "Machines come from independent providers on Akash. If nobody offers the GPU, the order cancels and you pay nothing."],
  ["No account, no card", "A wallet signature signs you in. There's no form, no email and no sales call."],
];

const VRAM_STEPS = [
  ["Deposit", "Put in USDG. It goes into a lending vault and stays yours. Take it out whenever you want."],
  ["Earn", "Your deposit earns interest. Keep that interest as vRAM and every $1 becomes 1.2 vRAM. Or withdraw it as cash at 1 to 1."],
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
    <>
      <Backdrop />
      <main className="wrap">
        <Header />

        <div className="hero">
          <div>
            <Channels />
            <p>Rent a real GPU on Robinhood Chain and pay only for the seconds it runs. Add a dollar of USDG, press start, and you're in a notebook with the card attached.</p>
            <div className="row">
              <a className="pill" href="/market">
                Rent a GPU
              </a>
              <a className="pill ghost" href="#how">
                How it works
              </a>
            </div>
            <div className="chips-pay" aria-label="Ways to pay">
              <span>Pay with</span>
              <b>USDG</b>
              <i>Next: NVDA, AMD and vRAM</i>
            </div>
          </div>
          <div className="hero-side">
            <TvStage />
          </div>
        </div>

        <Stats />

        <section id="how">
          <div className="head">
            <div>
              <h2>Rent in three steps.</h2>
              <p>From a wallet to a running GPU, with nothing to fill in.</p>
            </div>
            <a className="pill" href="/market">
              Open the marketplace
            </a>
          </div>
          <div className="grid3">
            {RENT_STEPS.map(([t, d], i) => (
              <div className="tile" key={t}>
                <div className="n">{i + 1}</div>
                <h3>{t}</h3>
                <p>{d}</p>
              </div>
            ))}
          </div>
          <PriceStrip />
        </section>

        <section id="proof">
          <h2>It already works.</h2>
          <p>The first rental ran on 4 December 2026. These are its real numbers, and the payment is public.</p>
          <div className="receipt">
            <dl>
              <dt>Paid</dt>
              <dd>$1.00 in USDG</dd>
              <dt>GPU</dt>
              <dd>RTX 3090, 24 GB</dd>
              <dt>Setup</dt>
              <dd>Jupyter notebook</dd>
              <dt>Ran for</dt>
              <dd>68 seconds</dd>
              <dt>Charged</dt>
              <dd>$0.0038</dd>
            </dl>
            <a className="pill ghost" href={`${EXPLORER}/tx/${FIRST_PAYMENT}`} target="_blank" rel="noreferrer">
              See the payment onchain
            </a>
          </div>
          <div className="grid4 trust">
            {TRUST.map(([t, d]) => (
              <div className="tile" key={t}>
                <h3>{t}</h3>
                <p>{d}</p>
              </div>
            ))}
          </div>
          <p className="fine">
            Payment contract:{" "}
            <a href={`${EXPLORER}/address/${PAY_CONTRACT}`} target="_blank" rel="noreferrer">
              {PAY_CONTRACT}
            </a>
          </p>
        </section>

        <section id="pay">
          <h2>How you pay</h2>
          <p>One way today, with two more on the way.</p>
          <div className="paynow">
            <div className="tile now">
              <div className="n">USDG</div>
              <h3>Live now</h3>
              <p>The dollar stablecoin on Robinhood Chain. Add any amount as credit and spend it by the second.</p>
            </div>
            <div className="tile">
              <h3>Next: NVDA and AMD</h3>
              <p>Pay for GPUs with the stock tokens of the companies that make them, without selling first.</p>
            </div>
            <div className="tile">
              <h3>Then: vRAM</h3>
              <p>Compute credits earned from the interest on your USDG. More on that below.</p>
            </div>
          </div>
        </section>

        <section id="vram" className="vram">
          <h2>Next: yield in, compute out.</h2>
          <p>Not live yet. vRAM will turn the interest on your USDG into GPU time. You keep your dollars, and what they earn pays the bill.</p>
          <div className="grid3">
            {VRAM_STEPS.map(([t, d], i) => (
              <div className="tile" key={t}>
                <div className="n">{i + 1}</div>
                <h3>{t}</h3>
                <p>{d}</p>
              </div>
            ))}
          </div>
          <div className="box hero-calc calc-wide">
            <div className="box-head">
              <h2>Your USDG, in GPU hours</h2>
              <span className="tag">Example</span>
            </div>
            <VramCalc />
          </div>
          <div className="duo">
            <div className="tile">
              <h3>Keep it as vRAM: $1 becomes 1.2</h3>
              <p>Interest you keep as credits is worth 20% more compute. That's the reward for spending it here.</p>
            </div>
            <div className="tile">
              <h3>Or take the cash: $1 stays $1</h3>
              <p>Not building this month? Withdraw your interest as normal. Nothing is locked.</p>
            </div>
          </div>
          <div className="notify-wrap">
            <h3>Want in when vRAM opens?</h3>
            <Notify />
          </div>
        </section>

        <section id="faq" className="faq">
          <h2>Questions</h2>
          <p>The short answers.</p>
          {FAQ.map(([q, a]) => (
            <details key={q}>
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </section>

        <Footer />
      </main>
    </>
  );
}
