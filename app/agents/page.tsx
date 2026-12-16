import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Metadata } from "next";
import { Shell } from "@/components/Site";

export const metadata: Metadata = {
  title: "For agents | Velvet",
  description: "How an AI agent rents a GPU on Velvet with nothing but a wallet key.",
};

const STEPS: [string, string, string][] = [
  ["Sign in", "POST /api/auth", "Ask for a message, sign it with the wallet, and get a token back. Or skip it: use an Allowance key the wallet owner made for you."],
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

        <h3 className="sub">Plug Velvet into an agent as tools</h3>
        <p className="quiet">
          Velvet runs a tool server (Model Context Protocol) at <b>https://www.velvet.computer/api/mcp</b>. Add that address to any agent that takes a remote tool server and it gets eleven tools to list GPUs, price a job, rent, check, stop, set limits and idle stop, and place limit orders.
        </p>
        <p className="quiet">Listing GPUs and pricing a job work with no sign-in. The rest need a token sent as an Authorization header: the wallet token from above, or an Allowance key.</p>

        <h3 className="sub">Allowance</h3>
        <p className="quiet">
          Give your agent a budget instead of your wallet. On <a href="/machines">My machines</a>, make an agent key with a budget in total, per day or per week. You can also cap its hourly rate, how long one machine runs, which GPUs it may rent and when the key ends. The agent sends the key as Authorization: Bearer and rents like any wallet.
        </p>
        <p className="quiet">
          Every machine it starts gets a stop time that fits what&apos;s left, so it can&apos;t go over even if nobody is watching. It only sees its own machines, and it can&apos;t move credit or make keys. Revoke the key and its machines stop at once.
        </p>
        <pre className="ag-code">
          <code>{`curl -s https://www.velvet.computer/api/mcp \\
  -H "content-type: application/json" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_gpus","arguments":{}}}'`}</code>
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
