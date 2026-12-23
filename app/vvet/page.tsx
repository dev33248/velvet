import type { Metadata } from "next";
import { Shell } from "@/components/Site";
import { Contract } from "@/components/Token";
import { BURNS, burned, TEAM_HOLDS, TOTAL_SUPPLY, VVET } from "@/lib/token";

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

export const metadata: Metadata = {
  title: "$VVET | Velvet",
  description: "The official $VVET contract, how the burn works, and every burn with its transaction.",
};

const STEPS = [
  ["Someone rents a GPU", "and pays for the seconds they use."],
  ["Velvet keeps a fee", "on that rental."],
  ["A share buys $VVET", "on the open market, at the market price."],
  ["It gets burned", "Sent to a burn address. Gone for good."],
  ["We list it here", "with the transaction, so you can check it."],
];

export default function Page() {
  return (
    <Shell>
      <section className="market">
        <div className="head">
          <div>
            <h2>$VVET</h2>
            <p>The coin of Velvet. There is one contract, on {VVET.chain}. If an address differs by even one character, it isn't ours.</p>
          </div>
        </div>
        <Contract address={VVET.address} />
        <p className="quiet" style={{ marginTop: 12 }}>
          <a href={VVET.pons} target="_blank" rel="noreferrer">
            Buy on Pons
          </a>
          {"  ·  "}
          <a href={VVET.chart} target="_blank" rel="noreferrer">
            Chart on DexScreener
          </a>
          {"  ·  "}
          <a href={VVET.telegram} target="_blank" rel="noreferrer">
            Telegram
          </a>
        </p>

        <h3 className="sub">Supply</h3>
        <ul className="board small" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))" }}>
          <li>
            <span>Total supply</span>
            <b>{fmt(TOTAL_SUPPLY)}</b>
            <em>All of it went to the launch curve at creation. The contract has no owner and no way to mint more.</em>
          </li>
          <li>
            <span>Burned so far</span>
            <b>{fmt(burned())}</b>
            <em>{((burned() / TOTAL_SUPPLY) * 100).toFixed(2)}% of supply, listed burn by burn below.</em>
          </li>
          <li>
            <span>Circulating</span>
            <b>{fmt(TOTAL_SUPPLY - burned())}</b>
            <em>Total supply minus everything burned.</em>
          </li>
          <li>
            <span>Held by the team</span>
            <b>{fmt(TEAM_HOLDS)}</b>
            <em>{((TEAM_HOLDS / TOTAL_SUPPLY) * 100).toFixed(1)}%, bought on the open market. The wallet is tagged Team on FOMO.</em>
          </li>
        </ul>

        <h3 className="sub">What it does</h3>
        <p className="quiet">A share of what Velvet earns on rentals is used to buy $VVET on the open market and burn it. No rentals, no burn.</p>
        <ol className="board steps">
          {STEPS.map(([t, d], i) => (
            <li key={t}>
              <span>Step {i + 1}</span>
              <b>{t}</b>
              <em>{d}</em>
            </li>
          ))}
        </ol>

        <h3 className="sub">Every burn</h3>
        {BURNS.length === 0 ? (
          <p className="quiet">No burns yet. The first one will be listed here with its transaction.</p>
        ) : (
          <ul className="past status">
            {BURNS.map((b) => (
              <li key={b.n}>
                <div>
                  <b>
                    Burn #{b.n}: {b.amount}
                  </b>
                  <span>{b.date}</span>
                </div>
                <a className="pill ghost" href={b.tx} target="_blank" rel="noreferrer">
                  See the transaction
                </a>
              </li>
            ))}
          </ul>
        )}

        <h3 className="sub">What it isn't</h3>
        <ul className="past status">
          {[
            ["You don't need it to rent", "GPUs on Velvet are paid for in USDG or compute stocks like NVDA and AMD."],
            ["It isn't vRAM", "vRAM is a planned compute credit. $VVET is the project's coin. They're separate."],
            ["It pays no income", "Holding it gives no share of Velvet's revenue."],
            ["It's no promise about price", "Burns reduce supply. What the market does with that isn't ours to predict."],
          ].map(([t, d]) => (
            <li key={t}>
              <div>
                <b>{t}</b>
                <span>{d}</span>
              </div>
            </li>
          ))}
        </ul>
        <p className="quiet" style={{ marginTop: 18 }}>
          This is not financial advice. The only site is velvet.computer. We never DM first, and we never ask for your keys.
        </p>
      </section>
    </Shell>
  );
}
