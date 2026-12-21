import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Shell } from "@/components/Site";
import { STOCKS } from "@/lib/stocks";

export const metadata: Metadata = {
  title: "Docs | Velvet",
  description: "How Velvet works: renting a GPU, credit and billing, setups, limits, contracts and fixes for common problems.",
};

const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
const PAY = "0xf4a941fe1d6329ae0789076e6a0bcf8f25cce9b5";
const scan = (a: string) => `https://robin.etherscan.io/address/${a}`;

const SECTIONS: { id: string; title: string; body: ReactNode }[] = [
  {
    id: "overview",
    title: "What Velvet is",
    body: (
      <>
        <p>Velvet rents NVIDIA GPUs by the second. You pay from a wallet on Robinhood Chain, and the machine is ready to use in a few minutes, with nothing to install.</p>
        <p>There are no accounts, emails or sales calls. Your wallet is your account. You add credit in USDG, a machine draws it down while it runs, and you stop it whenever you like.</p>
      </>
    ),
  },
  {
    id: "start",
    title: "Quick start",
    body: (
      <ol>
        <li>
          Open the <a href="/market">marketplace</a> and connect a wallet.
        </li>
        <li>Pick a GPU and press Rent. Choose what should be on it and how much credit to add. A dollar is enough to try it.</li>
        <li>Approve the payment in your wallet, then press Start machine.</li>
        <li>
          Wait one to three minutes. <a href="/machines">My machines</a> shows an Open button when it's up.
        </li>
        <li>Press Stop when you're done. Billing ends that second.</li>
      </ol>
    ),
  },
  {
    id: "need",
    title: "What you need",
    body: (
      <>
        <ul>
          <li>An Ethereum wallet, such as MetaMask or Rabby. On a phone, open Velvet inside your wallet app's browser.</li>
          <li>USDG on Robinhood Chain to pay with.</li>
          <li>A little ETH on Robinhood Chain for network fees.</li>
        </ul>
        <table>
          <tbody>
            <tr>
              <th>Chain</th>
              <td>Robinhood Chain</td>
            </tr>
            <tr>
              <th>Chain ID</th>
              <td>
                <code>4663</code>
              </td>
            </tr>
            <tr>
              <th>RPC</th>
              <td>
                <code>https://rpc.mainnet.chain.robinhood.com</code>
              </td>
            </tr>
            <tr>
              <th>Explorer</th>
              <td>
                <a href="https://robin.etherscan.io" target="_blank" rel="noreferrer">
                  robin.etherscan.io
                </a>
              </td>
            </tr>
          </tbody>
        </table>
        <p>If your wallet doesn't have the chain yet, Velvet asks to add it when you pay.</p>
      </>
    ),
  },
  {
    id: "billing",
    title: "Credit and billing",
    body: (
      <ul>
        <li>Credit is prepaid in USDG, or in NVDA or AMD stock tokens. Any amount works in USDG, and stock payments start at $1.</li>
        <li>You're billed by the second at the hourly price shown when you rented. A minute on an RTX 3090 costs about a third of a cent.</li>
        <li>Billing starts when the machine is running, not when you order it.</li>
        <li>If a machine fails to start, the order cancels and you aren't charged.</li>
        <li>You can set a limit when you rent, in minutes or in dollars. The machine stops itself when it gets there, and you're never charged past it.</li>
        <li>When your credit runs out, the machine is stopped. My machines warns you when less than ten minutes is left, and can send a browser notification if you allow it.</li>
        <li>Unused credit stays on your account for next time. Withdrawing credit back to your wallet isn't available yet.</li>
        <li>Stock tokens are credited at 99% of their Chainlink price in the block your payment lands in. The 1% covers price moves while the payment confirms.</li>
      </ul>
    ),
  },
  {
    id: "gpus",
    title: "Choosing a GPU",
    body: (
      <>
        <p>The number that matters most is GPU memory. It decides how big a model fits on the card.</p>
        <table>
          <thead>
            <tr>
              <th>GPU memory</th>
              <th>Good for</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>16 GB</td>
              <td>Notebooks and small models</td>
            </tr>
            <tr>
              <td>24 GB</td>
              <td>Flux and SDXL images, mid-size chat models</td>
            </tr>
            <tr>
              <td>32 to 40 GB</td>
              <td>Chat models up to about 35B, fast images</td>
            </tr>
            <tr>
              <td>48 GB</td>
              <td>Big image and video models</td>
            </tr>
            <tr>
              <td>80 GB</td>
              <td>70B chat models and fine-tuning</td>
            </tr>
          </tbody>
        </table>
        <p>Prices follow the market and refresh about every two minutes. Stock changes too, so a card that's listed now can be gone a minute later. Some cards come in two memory sizes at different prices. Not sure which to pick? Tell the marketplace what you want to run and it puts the cheapest card that fits first, or use Ask Velvet.</p>
      </>
    ),
  },
  {
    id: "setups",
    title: "What's on the machine",
    body: (
      <>
        <h4>Jupyter notebook</h4>
        <p>A notebook in your browser with PyTorch installed and the GPU attached. The link from My machines signs you in, so keep it to yourself. To check the card, open a Terminal in Jupyter and run <code>nvidia-smi</code>.</p>
        <h4>Browser desktop</h4>
        <p>A full Linux desktop that opens in a browser tab. My machines shows the username and password to sign in with.</p>
        <p>Plain Linux over SSH and a ready-made image generator are planned but not available yet.</p>
      </>
    ),
  },
  {
    id: "running",
    title: "Running a machine",
    body: (
      <ul>
        <li>Starting usually takes one to three minutes while a provider takes the order and loads the machine.</li>
        <li>If no provider offers the GPU within three minutes, or the machine doesn't come up within twelve, the order cancels by itself at no charge.</li>
        <li>My machines shows how long it has run, what it has cost so far and how long your credit lasts at that rate.</li>
        <li>Stop ends billing that second. Past rentals stay listed, each with a receipt you can save or post, and a Rent again link that opens the same order at today's price.</li>
      </ul>
    ),
  },
  {
    id: "files",
    title: "Your files",
    body: (
      <>
        <p>Files on a machine are deleted when it stops, whether you stopped it or your credit ran out. To keep them, use a workspace: name one under More options when you rent, or press Keep on a running machine. Its folder is saved when the machine stops and copied into the next machine you start with it, on any provider. Up to 5 workspaces of 2 GB each.</p>
        <p>API keys and tokens go on the Secrets page. Pick them under More options and they're set as environment variables on the machine, without ever going in a link or a log.</p>
        <p>Machines run on hardware owned by independent providers on the Akash network. Treat one like any rented cloud machine, and don't leave keys or passwords on it that you couldn't afford to lose.</p>
      </>
    ),
  },
  {
    id: "api",
    title: "One API for your models",
    body: (
      <>
        <p>Every Hugging Face model you start as an API is also reachable at one OpenAI-style address, so your code doesn't change when a machine does. Use any agent key from the <a href="/pocket">Pocket page</a> as the API key.</p>
        <pre>{`base_url: https://www.velvet.computer/api/v1
api_key:  vk_... (an agent key)
model:    the Hugging Face name, like Qwen/Qwen3-8B, or "auto"`}</pre>
        <p>Chat completions, completions and streaming work. GET /api/v1/models lists what's running. With two machines on the same model, requests are shared between them. The router is free; the machines are billed by the second as usual.</p>
      </>
    ),
  },
  {
    id: "limits",
    title: "Limits",
    body: (
      <ul>
        <li>One wallet can run 3 machines at a time.</li>
        <li>One wallet can start 10 machines an hour.</li>
        <li>One order can have 1 to 8 cards.</li>
      </ul>
    ),
  },
  {
    id: "agents",
    title: "Agents",
    body: (
      <p>
        An AI agent can use Velvet with nothing but a wallet key. It signs in, pays, rents and stops over plain web requests. The <a href="/agents">Agents page</a> has the steps and a working script, and <a href="/agents.md">agents.md</a> is the full reference.
      </p>
    ),
  },
  {
    id: "contracts",
    title: "Contracts",
    body: (
      <>
        <table>
          <tbody>
            <tr>
              <th>Payment contract</th>
              <td>
                <a href={scan(PAY)} target="_blank" rel="noreferrer">
                  <code>{PAY}</code>
                </a>
              </td>
            </tr>
            <tr>
              <th>USDG token</th>
              <td>
                <a href={scan(USDG)} target="_blank" rel="noreferrer">
                  <code>{USDG}</code>
                </a>
              </td>
            </tr>
            <tr>
              <th>NVDA stock token</th>
              <td>
                <a href={scan(STOCKS.NVDA.token)} target="_blank" rel="noreferrer">
                  <code>{STOCKS.NVDA.token}</code>
                </a>
              </td>
            </tr>
            <tr>
              <th>AMD stock token</th>
              <td>
                <a href={scan(STOCKS.AMD.token)} target="_blank" rel="noreferrer">
                  <code>{STOCKS.AMD.token}</code>
                </a>
              </td>
            </tr>
          </tbody>
        </table>
        <p>Adding credit is two wallet steps. The first lets the payment contract take the amount, and the second makes the payment. Velvet reads the amount from the chain and credits the wallet that paid. Paying with NVDA or AMD is one step: the tokens go straight to Velvet's treasury, and Velvet values them at the Chainlink price in that block.</p>
      </>
    ),
  },
  {
    id: "vram",
    title: "vRAM",
    body: (
      <p>
        vRAM is Velvet's planned compute credit, where the interest on a USDG deposit pays for GPU time. It isn't live yet, and the figures on the home page are examples. Renting with USDG came first, then paying with NVDA and AMD stock tokens. vRAM is next.
      </p>
    ),
  },
  {
    id: "fixes",
    title: "When something goes wrong",
    body: (
      <>
        <h4>I paid but my credit shows $0</h4>
        <p>Credit goes to the wallet that paid. Make sure the wallet connected to Velvet is that same one, then reload My machines. If it's still missing, keep the transaction hash from your wallet, because it's the proof of payment.</p>
        <h4>The payment failed in my wallet</h4>
        <p>The usual cause is no ETH on Robinhood Chain for the network fee, or not enough USDG in that wallet. Add what's missing and try again. Nothing is charged for a failed payment.</p>
        <h4>"No provider offered this GPU"</h4>
        <p>Nobody on the network took the order in time, so it was cancelled at no charge. Try again in a minute or pick another card.</p>
        <h4>The site keeps asking me to connect</h4>
        <p>If you have several wallets installed, pick one in the wallet chooser. Velvet remembers it on that device.</p>
      </>
    ),
  },
];

export default function DocsPage() {
  return (
    <Shell>
      <section className="market docs">
        <div className="head">
          <div>
            <h2>Docs</h2>
            <p>How Velvet works, from your first dollar of credit to stopping a machine.</p>
          </div>
        </div>
        <div className="docs-grid">
          <nav className="docs-nav" aria-label="Docs sections">
            {SECTIONS.map((s) => (
              <a key={s.id} href={`#${s.id}`}>
                {s.title}
              </a>
            ))}
          </nav>
          <div className="docs-body">
            {SECTIONS.map((s) => (
              <section key={s.id} id={s.id}>
                <h3>{s.title}</h3>
                {s.body}
              </section>
            ))}
          </div>
        </div>
      </section>
    </Shell>
  );
}
