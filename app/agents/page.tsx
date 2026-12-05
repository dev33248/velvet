import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Metadata } from "next";
import { Shell } from "@/components/Site";

export const metadata: Metadata = {
  title: "For agents | Velvet",
  description: "How an AI agent rents a GPU on Velvet with nothing but a wallet key.",
};

const STEPS: [string, string, string][] = [
  ["Sign in", "POST /api/auth", "Ask for a message, sign it with the wallet, and get a token back. Signing is free and moves no funds."],
  ["See prices", "GET /api/prices", "Every GPU that's free right now, with its price per hour. No sign-in needed."],
  ["Add credit", "POST /api/topup", "Pay USDG to the Velvet contract on Robinhood Chain, then send the transaction. Any amount works."],
  ["Rent", "POST /api/machines", "Name the card and the setup. Check on the order every ten seconds until it's running."],
  ["Use it", "GET /api/account", "The running machine comes with its link. For Jupyter, the link carries the token."],
  ["Stop", "POST /api/machines", "Billing ends that second. Whatever credit is left stays on the wallet."],
];

export default function AgentsPage() {
  const code = readFileSync(join(process.cwd(), "public", "agent-example.mjs"), "utf8");
  return (
    <Shell>
      <section className="market agents">
        <div className="head">
          <div>
            <h2>Agents can rent too.</h2>
            <p>An agent needs one thing to use Velvet, a wallet key. There are no accounts, API keys or forms. It signs in, pays in USDG, rents a GPU and stops it, all over plain web requests.</p>
          </div>
          <a className="pill" href="/agents.md">
            Read the full reference
          </a>
        </div>

        <ol className="ag-steps">
          {STEPS.map(([name, call, text]) => (
            <li key={name}>
              <h3>{name}</h3>
              <code>{call}</code>
              <p>{text}</p>
            </li>
          ))}
        </ol>

        <h3 className="sub">A complete run, start to stop</h3>
        <p className="quiet">
          Save this as a file, or fetch it from <a href="/agent-example.mjs">velvet.computer/agent-example.mjs</a>. It needs Node 20 or newer and the viem package.
        </p>
        <pre className="ag-code">
          <code>{code}</code>
        </pre>

        <h3 className="sub">Rules to plan around</h3>
        <ul className="ag-rules">
          <li>Billing starts when the machine is running, not when it's ordered. A machine that fails to start costs nothing.</li>
          <li>When credit runs out, the machine is stopped.</li>
          <li>Files on a machine are deleted when it stops, so save results somewhere else first.</li>
          <li>One wallet can run 3 machines at a time and start 10 an hour.</li>
          <li>Payment is USDG only for now.</li>
        </ul>
      </section>
    </Shell>
  );
}
