import { GpuCards, PriceTape, Stats, VramCalc } from "@/components/Live";
import { Backdrop, Footer, Header } from "@/components/Site";
import { TvSet } from "@/components/Smile";

const VRAM_STEPS = [
  ["Deposit", "Put in USDG, NVDA or AMD. It goes into a lending vault and stays yours. Take it out whenever you want."],
  ["Earn", "Your deposit earns interest. Keep that interest as vRAM and every $1 becomes 1.2 vRAM. Or withdraw it as cash at 1 to 1."],
  ["Compute", "Spend vRAM on any GPU in the marketplace. 1 vRAM is $1 of GPU time."],
];

const PAY = [
  ["USDG", "The dollar stablecoin on Robinhood Chain. The simplest way to pay."],
  ["NVDA", "Pay for Nvidia GPUs with your Nvidia stock tokens."],
  ["AMD", "Hold AMD instead? That works too."],
  ["vRAM", "Credits earned from your deposits. Each one is worth more than the dollar that made it."],
];

const FAQ = [
  ["What is Velvet?", "A GPU marketplace on Robinhood Chain. Pick a GPU, pick how long you need it, pay, and get a link to a machine that's already set up."],
  ["Why would I use it over a normal GPU cloud?", "Two reasons. You pay with what you already hold onchain, including stock tokens. And with vRAM, the interest on your holdings can cover the bill, so the GPU stops being a cost."],
  ["What is vRAM?", "Velvet's compute credit. 1 vRAM buys $1 of GPU time. You get it by topping up, or by keeping the interest from a deposit as credits, where every $1 becomes 1.2 vRAM."],
  ["Do I lose my deposit?", "No. Only the interest turns into vRAM. Your deposit stays yours and you can withdraw it. Lending always carries some risk, and rates move, so treat the numbers on this page as examples."],
  ["Can I cash out vRAM?", "Interest can be withdrawn as cash at 1 to 1 before you turn it into vRAM. Once it's vRAM, it's for compute. That's what pays for the 1.2x bonus."],
  ["Is vRAM live?", "Not yet. The marketplace comes first. Deposits and vRAM open after."],
  ["What happens when my time ends?", "The machine switches off and everything on it is deleted. Save or download your work before then, or add more time."],
  ["Where do the GPUs come from?", "From Akash, an open marketplace where data centres compete to rent out their machines. Velvet picks the cheapest one that fits and adds a small fee."],
  ["Do I have to use the chat?", "No. Buy straight from the marketplace. The chat is there if you'd like help choosing."],
];

export default function Home() {
  return (
    <>
      <Backdrop />
      <main className="wrap">
        <Header />

        <div className="hero">
          <div>
            <h1>
              <span>Yield in.</span>
              <span>Compute out.</span>
            </h1>
            <p>The GPU marketplace where your portfolio pays the bill. Rent by the hour with USDG, NVDA or AMD. Or deposit them, and let the interest cover your compute.</p>
            <div className="row">
              <a className="pill" href="/market">
                Browse GPUs
              </a>
              <a className="pill ghost" href="#vram">
                How vRAM works
              </a>
            </div>
          </div>
          <div className="box hero-calc">
            <div className="box-head">
              <h2>What could your holdings run?</h2>
              <span className="tag">Example</span>
            </div>
            <VramCalc compact />
          </div>
        </div>

        <Stats />

        <PriceTape />

        <section id="market">
          <div className="head">
            <div>
              <h2>Pick a GPU. Pay. Build.</h2>
              <p>Live prices from the market, updated every couple of minutes. No account and no sales call.</p>
            </div>
            <a className="pill" href="/market">
              Open the marketplace
            </a>
          </div>
          <GpuCards />
        </section>

        <section id="vram" className="vram">
          <span className="tag">Coming soon</span>
          <h2>vRAM turns your holdings into GPU hours</h2>
          <p>Most people sell assets to pay for compute. With vRAM you keep them, and the interest they earn pays instead.</p>
          <div className="grid3">
            {VRAM_STEPS.map(([t, d], i) => (
              <div className="tile" key={t}>
                <div className="n">{i + 1}</div>
                <h3>{t}</h3>
                <p>{d}</p>
              </div>
            ))}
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
        </section>

        <section id="pay">
          <h2>Pay your way</h2>
          <p>Four ways to pay, one price. Pick whichever you're holding.</p>
          <div className="grid4">
            {PAY.map(([t, d]) => (
              <div className="tile" key={t}>
                <div className="n">{t}</div>
                <p>{d}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="faq" className="faq">
          <div className="head">
            <div>
              <h2>Questions</h2>
              <p>The short answers.</p>
            </div>
            <TvSet />
          </div>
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
