import type { Metadata } from "next";
import { Shell } from "@/components/Site";

export const metadata: Metadata = {
  title: "Changelog | Velvet",
  description: "Everything we've shipped on Velvet, by date. The code is open source on GitHub.",
};

// What shipped, newest first. Each line is something a person can use or check.
const LOG: [string, string[]][] = [
  ["29 Dec 2026", ["Team wallets: on Pocket, tap Add a teammate, paste their wallet and set a budget. They sign in with their own wallet, pick your team in the side panel and rent from your credit, never past their budget. They see what's left in their budget, not your balance, and can't use your secrets or workspaces.", "More GPUs: a second GPU network now feeds the marketplace, including the RTX 4090. Desktops, image generation, Jupyter, SSH and chat all run on it."]],
  ["28 Dec 2026", ["vEarn is live: deposit USDG and earn from lending vaults on Robinhood Chain. Two tiers to start, Steady and Stocks, with rates read straight from the chain. Your position is held in your name by the VelvetEarn contract, which Velvet can't move or freeze. Deposits start capped while it beds in."]],
  ["24 Dec 2026", ["Name your machines: tap Name it on any running machine to call it something you'll recognise, like \"Flux trainer\". Handy when a few run at once.", "Kept by the second: every finished rental now shows what hourly billing would have charged for it, and Spending adds it all up."]],
  ["23 Dec 2026", ["Gift credit: send some of your Velvet credit to any wallet from the side panel, with a short note. It lands at once, even if they have never signed in, and they get a Telegram message if they have it connected.", "Pay with more of the compute stack: TSM, ASML, MU, INTC, SNDK, DELL, CRWV, NBIS, ORCL, MSFT, GOOGL, AMZN and META stock tokens now work next to NVDA and AMD, credited at 99% of their Chainlink price like before."]],
  ["21 Dec 2026", ["Auto-recovery: choose Restart it elsewhere under More options and, if a provider drops your machine, Velvet starts the same setup on another provider with what's left of your limit, up to twice. Workspaces on running machines are now also saved every 30 minutes, so a replacement picks up from a recent copy.", "Console on every machine: a terminal that runs commands right on the card (cd carries over between commands) and a Logs tab that shows what the machine's app is printing, refreshed every few seconds.", "One API for your models: every model you run as an API is also reachable at velvet.computer/api/v1, OpenAI-style, with any agent key. Requests are shared across machines running the same model, and streaming works.", "Workspaces: keep a machine's files, models and settings between rentals. Pick or name a workspace when you rent and it's copied in once the machine is up, then saved again when it stops, on any provider. Up to 5 workspaces of 2 GB each, free for now.", "Private secrets: store API keys and tokens once on the new Secrets page, then pick them in the rent window to load them into a machine as environment variables. Values are encrypted and never shown again. Schedules and Rent again keep the secrets you picked.", "Scheduled rentals: set a GPU to start on the days and time you pick, like weekdays at 02:00 for 3 hours. Velvet starts it from your credit every time and stops it when the run is over. Manage them on the new Schedules page.", "Abliterated models are open to everyone. No more early access requests.", "Sold-out GPUs now show on the marketplace. Tap Tell me when it's free and we'll message you on Telegram and on the site the moment one comes back."]],
  ["19 Dec 2026", ["$VVET holder price: wallets holding 1,000,000 $VVET pay 20% less on every machine. The balance is checked when the machine starts, and that price holds for the whole rental.", "Telegram alerts: connect Telegram from the side panel and our bot messages you when a machine is ready, its model has downloaded, it is 15 minutes from its limit, it stops, or credit is running low. Works with Velvet closed. Send /status to the bot to see what's running.", "Rent again in one tap: the same GPU, setup, model, limits and region as last time, at today's price.", "Share a machine for an hour, a day, or until it stops, and end the link any time. You can choose to show the password or API key on the share page.", "Install Velvet as an app on your phone or computer, with a page for when you're offline.", "Spending charts: the last 30 days, where your money went by GPU, and what this month is on pace for."]],
  ["18 Dec 2026", ["A new look across the whole site: a rebuilt home page, and a dashboard with a side panel where Orders, Pocket and Spending each have their own page.", "Quick jump: press Ctrl+K (⌘K on a Mac) or / anywhere in the app to reach any page, rent any GPU at today's price, open a running machine or add credit.", "Alerts: turn them on in the side panel and your browser pings you when a machine is ready, its model has finished downloading, it is five minutes from its limit, it has stopped, or credit is down to ten minutes. The tab title shows how many machines are running.", "Model download progress on the machine card, and burn #3 listed on the $VVET page."]],
  ["17 Dec 2026", ["Starting a machine now shows each step: order placed, provider found and where, loading your setup with how long it usually takes, ready.", "When providers only offer above the listed price, you can take the offer in one tap instead of waiting. When a card gets no offers, we suggest one that's free right now.", "New machines stop after 1 hour and after 30 minutes idle by default, so nothing runs all night by accident. Change either when you rent.", "Machines go to providers that ran your setup recently when their price is close, so they load faster.", "The rent window keeps the extras under More options, and says up front when Velvet is too busy to start a machine.", "Velvet keeps its Akash credit topped up by itself."]],
  ["16 Dec 2026", ["Pocket: give an AI agent its own key with a budget per day, per week or in total, a top hourly rate, allowed GPUs and an end date. Every machine it starts stops itself before the budget runs out. Revoke the key and its machines stop.", "Idle stop: a machine stops once its GPU has sat under 5% use for the time you pick.", "See which countries each GPU is in, pick a region when you rent, and see where your machine is running.", "Run any public Hugging Face model: paste a link and get a chat page or an OpenAI-style API, after a check that it fits the card. One-tap buttons for Qwen3.8, Gemma 4 and Qwen3.5, plus abliterated versions in early access.", "Live GPU stats on every running machine: use, memory and temperature, read from inside the machine.", "Save files: pack a folder on a running machine and keep it for 7 days, so stopping doesn't lose your work."]],
  ["15 Dec 2026", ["Pay with NVDA and AMD stock tokens. They go straight to Velvet in one transfer and are credited at 99% of their Chainlink price in the block they land in.", "Velvet is open source under the AGPL v3.0, with a new README, security policy and contributor guide.", "Supply on the $VVET page: total, burned, circulating and what the team holds.", "This changelog."]],
  ["14 Dec 2026", ["$VVET launched on Robinhood Chain, with an official page for the contract, how the burn works and every burn.", "Limit orders: name the most you'll pay per hour and Velvet rents the card when the market gets there. Agents can place them too.", "The whole site in six languages: English, 中文, Español, 한국어, Русский and Türkçe.", "Burns #1 and #2, 18,975,213 $VVET in total."]],
  ["13 Dec 2026", ["A public live board with running machines, rentals and GPU time sold.", "A status page that checks the market, accounts, billing and machine starts.", "An MCP tool server, so any agent can list GPUs, price a job, rent and stop.", "Add time to a running machine or remove its limit.", "Spending totals and a CSV export of every rental."]],
  ["12 Dec 2026", ["Price alerts in the browser, and for agents by webhook.", "Each card's start record: how often it started and how long it took.", "Four new setups: ComfyUI, Open WebUI chat, Ubuntu over SSH and your own Docker image.", "Share links for a running machine.", "Price history, side-by-side compare and saved setups.", "Job estimates: time and cost for a batch of images or hours of audio on every card."]],
  ["11 Dec 2026", ["Pick a card by what you want to run.", "Rent again in one tap, and a receipt worth posting."]],
  ["8 Dec 2026", ["A spending limit on every machine, a low-credit warning, and a billing sweep every five minutes."]],
  ["5 Dec 2026", ["Docs: how Velvet works, billing, setups, limits, contracts and fixes.", "Sign-in for programs and agents, an HTTP reference and a working example agent.", "Phone layouts, a 404 page, a sitemap and share images."]],
  ["4 Dec 2026", ["Real GPUs on Akash: launch, stop and close, with orders cancelled if no provider answers in three minutes.", "The VelvetPay contract deployed on Robinhood Chain.", "Rent the exact GPU size you picked."]],
  ["3 Dec 2026", ["The billing backend: wallet sign-in, credit, per-second charging and stop.", "Pay as you go with no minimum.", "The first Velvet site and marketplace."]],
];

export default function Page() {
  return (
    <Shell>
      <section className="market">
        <div className="head">
          <div>
            <h2>Changelog</h2>
            <p>
              Everything we've shipped, by date. Every change is also in the code, which is <a href="https://github.com/dev33248/velvet">open source on GitHub</a>.
            </p>
          </div>
        </div>
        {LOG.map(([day, items]) => (
          <div key={day}>
            <h3 className="sub">{day}</h3>
            <ul className="past status">
              {items.map((t) => (
                <li key={t}>
                  <div>
                    <span style={{ color: "var(--paper)", fontSize: 16 }}>{t}</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </Shell>
  );
}
