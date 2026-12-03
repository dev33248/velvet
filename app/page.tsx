import { Chat } from "@/components/Chat";
import { Bars, Smile } from "@/components/Smile";

export default function Home() {
  return (
    <>
      <Bars />
      <main className="wrap">
        <header className="top">
          <Smile />
          <b>velvet</b>
          <span>vRAM yield: coming soon</span>
        </header>
        <div className="hero">
          <h1>
            Yield in.
            <br />
            Compute out.
          </h1>
          <p>Tell Velvet what you're building. It picks the GPU, prices it from the live market and gets it running. Pay in USDG on Robinhood Chain.</p>
        </div>
        <Chat />
        <div className="steps">
          <div>
            <h2>1. Ask</h2>
            <p>Say what you want to run and for how long, in plain English.</p>
          </div>
          <div>
            <h2>2. Pay</h2>
            <p>See the GPU, the time and the price up front. Pay in USDG from your wallet.</p>
          </div>
          <div>
            <h2>3. Build</h2>
            <p>Get a link to your machine, already set up. It switches off when your time ends.</p>
          </div>
        </div>
      </main>
      <Bars />
    </>
  );
}
