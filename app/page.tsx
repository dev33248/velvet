import { Chat } from "@/components/Chat";
import { Prices } from "@/components/Prices";
import { Smile, TvSet } from "@/components/Smile";
import { SETUPS } from "@/lib/catalog";

const STEPS = [
  ["Ask", "Say what you want to run and for how long, in plain English."],
  ["Pay", "See the GPU, the time and the price up front. Pay in USDG from your wallet."],
  ["Build", "Get a link to your machine, already set up. It switches off when your time ends."],
];

const TAPE = ["run a 70B chat model", "make images with Flux", "fine-tune a model overnight", "a Jupyter notebook with a GPU", "render in Blender", "an H100 for two hours"];

const FAQ = [
  ["What is Velvet?", "A way to rent a GPU by chatting. You describe the job, Velvet picks the GPU and the price, and you pay onchain."],
  ["Where do the GPUs come from?", "From Akash, an open marketplace where data centres compete to rent out their machines. Velvet picks the cheapest one that fits your job and adds a small fee."],
  ["How do I pay?", "In USDG on Robinhood Chain, from your own wallet. Payments open at launch."],
  ["What is vRAM?", "Velvet's compute credits. Later you'll be able to deposit stocks or USDG and let the yield pay for your GPU time. That part isn't live yet."],
];

export default function Home() {
  return (
    <>
      <div className="tv-bg" aria-hidden="true" />
      <div className="tv-fx" aria-hidden="true" />
      <main className="wrap">
        <header className="top">
          <Smile />
          <b>velvet</b>
          <nav>
            <a href="#gpus">GPUs</a>
            <a href="#how">How it works</a>
            <a href="#setups">Setups</a>
            <a href="#faq">FAQ</a>
          </nav>
          <a className="pill" href="#chat">
            Ask for a GPU
          </a>
        </header>

        <div className="hero">
          <div>
            <h1>
              <span>Yield in.</span>
              <span>Compute out.</span>
            </h1>
            <p>Tell Velvet what you're building. It picks the GPU, prices it from the live market and gets it running. Pay in USDG on Robinhood Chain.</p>
            <div className="row">
              <a className="pill" href="#chat">
                Ask for a GPU
              </a>
              <a className="pill ghost" href="#gpus">
                See live prices
              </a>
            </div>
          </div>
          <TvSet />
        </div>

        <div className="tape" aria-hidden="true">
          <div>
            {[0, 1].map((k) => (
              <span key={k}>
                {TAPE.map((t) => (
                  <span key={t}>
                    <i>&gt;</i> {t}
                  </span>
                ))}
              </span>
            ))}
          </div>
        </div>

        <div className="demo" id="chat" style={{ scrollMarginTop: 90 }}>
          <Chat />
          <div className="side">
            <Prices />
            <div className="box note">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h2>vRAM</h2>
                <span className="tag">Coming soon</span>
              </div>
              <p>Deposit stocks or USDG and let the yield pay for your GPU time. Your deposit stays yours.</p>
            </div>
          </div>
        </div>

        <section id="how">
          <h2>Three steps to a running GPU</h2>
          <p>No dashboards to learn and no machines to set up.</p>
          <div className="grid3">
            {STEPS.map(([t, d], i) => (
              <div className="tile" key={t}>
                <div className="n">{i + 1}</div>
                <h3>{t}</h3>
                <p>{d}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="setups">
          <h2>Ready when it starts</h2>
          <p>Every machine comes with one of these already installed.</p>
          <div className="grid5">
            {Object.values(SETUPS).map((s) => (
              <div className="tile" key={s.id}>
                <h3>{s.name}</h3>
                <p>{s.blurb}</p>
              </div>
            ))}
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

        <footer>
          <span>Velvet. Built on Robinhood Chain.</span>
          <span>GPUs supplied through Akash.</span>
        </footer>
      </main>
    </>
  );
}
