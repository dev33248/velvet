<p align="center"><img src=".github/banner.png" alt="Velvet. GPUs by the second." width="100%"></p>

<p align="center">
  <a href="https://www.velvet.computer">Website</a> ·
  <a href="https://www.velvet.computer/market">Marketplace</a> ·
  <a href="https://www.velvet.computer/docs">Docs</a> ·
  <a href="https://www.velvet.computer/agents">For agents</a> ·
  <a href="https://www.velvet.computer/status">Status</a>
</p>

# Velvet

Velvet is a GPU marketplace on Robinhood Chain. You pick a card, pay in USDG, and you're in a working machine in a few minutes. Billing runs by the second, with no minimum, and you can stop whenever you like. Whatever credit you don't use stays in your account.

The GPUs come from [Akash](https://akash.network), an open market of independent providers. Velvet handles the hard parts: finding a provider, starting the machine, billing it to the second and shutting it down when you're done or out of credit.

Your wallet is your account. There are no sign-up forms, emails or API keys, and an AI agent with a wallet can rent a GPU the same way a person does.

This is the whole product, front end to billing. We're open sourcing it so you can read exactly how your money is handled, run it yourself, or build on it.

## What it does today

**Renting**
- A live marketplace with every free card, priced from the Akash market and updated every few minutes.
- Six ready-made setups: Jupyter notebook, a Linux desktop in the browser, ComfyUI, Open WebUI chat, plain Ubuntu over SSH, or your own Docker image.
- Pay in USDG, or with NVDA and AMD stock tokens valued at their Chainlink price.
- Per-second billing from credit, with an optional auto-stop after a set time or spend.
- Machines that don't start within three minutes are cancelled automatically and cost nothing.

**Choosing**
- Job estimates: tell it how many images or hours of audio and see the time and cost on each card.
- Side-by-side comparison, price history, and a start record for each card.
- Limit orders: name the most you'll pay per hour and Velvet rents the card when the market gets there.
- Price alerts and saved setups.
- Where each card is, by country, and a region pick when you rent.

**After you rent**
- Run any public Hugging Face model as a chat page or an OpenAI-style API, with one-tap buttons for popular ones.
- Live GPU use, memory and temperature on the machine card.
- Idle stop: the machine stops once its GPU sits idle for the time you pick.
- Share links, spending totals and a CSV export of every rental.
- A public [live board](https://www.velvet.computer/live) and [status page](https://www.velvet.computer/status).

**For agents**
- A REST API with wallet sign-in. See [`public/agents.md`](public/agents.md).
- Pocket: agent keys with a budget per day, per week or in total, a top rate, allowed GPUs and an end date. The agent can never spend past it.
- An MCP tool server at `/api/mcp` with tools to list GPUs, estimate a job, rent, check, stop and place limit orders.
- A working example agent in [`public/agent-example.mjs`](public/agent-example.mjs).

**Everywhere**
- The site in English, 中文, Español, 한국어, Русский and Türkçe.

## How it works

```
 wallet ──sign in──▶ Velvet ──USDG──▶ VelvetPay contract (Robinhood Chain)
                        │
                        ├── credit ledger (Postgres)
                        │
                        └── order ──▶ Akash provider ──▶ your machine
                                                          │
          sweep every 5 min: charge by the second, stop when credit or limit runs out
```

1. **Sign in** by signing a short message with your wallet. No transaction, no gas.
2. **Top up** by paying USDG to the [VelvetPay](contracts/VelvetPay.sol) contract. The server reads the payment from the chain and credits the wallet that paid, exactly once.
3. **Rent.** Velvet places an order on Akash, picks the cheapest valid bid under a price ceiling, sends the setup and waits for the machine to answer.
4. **Billing** starts the moment the machine is ready. A sweep runs every five minutes (and on page loads) to charge running machines to the second and stop any that hit their limit or run out of credit.

## Contracts

| Contract | Chain | Address |
|---|---|---|
| VelvetPay | Robinhood Chain (4663) | [`0xf4a941fe1d6329ae0789076e6a0bcf8f25cce9b5`](https://robinhoodchain.blockscout.com/address/0xf4a941fe1d6329ae0789076e6a0bcf8f25cce9b5) |
| $VVET | Robinhood Chain (4663) | [`0x4b2979562ed0ee032b60bedc503550c7ab154728`](https://robinhoodchain.blockscout.com/token/0x4b2979562ed0ee032b60bedc503550c7ab154728) |

Deployment details are in [`contracts/deployments`](contracts/deployments). VelvetPay has not had an external audit.

## Run it yourself

You need Node 20 or newer.

```bash
git clone https://github.com/dev33248/velvet.git
cd velvet
npm install
cp .env.example .env.local
npm run dev        # http://localhost:3000
npm test           # billing, sign-in, store and sizing checks
```

The marketplace and prices work with no settings at all. Sign-in, billing and machines need a Postgres database (`DATABASE_URL`) and two secrets. With `LAUNCH_MODE=off`, the default, nobody can start a machine, so nobody can be charged by mistake.

## Settings

Copy `.env.example` to `.env.local`. On Vercel, add the same names under Project Settings, Environment Variables. Never commit real keys.

| Name | What it does |
|---|---|
| `DATABASE_URL` | Postgres connection. Neon works out of the box. |
| `SESSION_SECRET`, `CRON_SECRET` | Two long random strings. One signs logins, one guards operator routes. |
| `LAUNCH_MODE` | `off` (default), `dry` (billing clock runs with no real GPU, test credit only) or `live`. |
| `AKASH_MNEMONIC` | The Akash wallet that pays providers. Only needed for `live`. |
| `AKASH_CEILING` | How far over the listed price Velvet will accept a bid. Default 1.2, capped at 1.24. |
| `AKASH_RPC`, `AKASH_GRPC` | Optional comma-separated node lists. Sensible public defaults are built in. |
| `VELVET_MARKUP` | Multiplier on the Akash price. Default 1.25. |
| `HIDDEN_GPUS` | Cards to keep off the marketplace. |
| `NEXT_PUBLIC_PAYMENTS_LIVE` | `1` turns the pay button on. |
| `NEXT_PUBLIC_CHAIN_ID`, `NEXT_PUBLIC_RPC_URL` | Robinhood Chain details. |
| `NEXT_PUBLIC_USDG_ADDRESS`, `NEXT_PUBLIC_VELVETPAY_ADDRESS` | Token and payment contract addresses. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Optional. Friendlier wording from the Ask Velvet helper. |

## API

| Route | What it does |
|---|---|
| `POST /api/auth` | Wallet sign-in by signed message |
| `GET /api/prices` | Every free card with price, history and start record |
| `GET /api/account` | Balance, machines and spending for the signed-in wallet |
| `POST /api/topup` | Turns a confirmed USDG payment into credit |
| `POST /api/machines` | Start, stop, share or change the limit on a machine |
| `GET/POST/DELETE /api/orders` | Limit orders |
| `GET/POST/DELETE /api/alerts` | Price alerts |
| `POST /api/mcp` | MCP tool server for agents |
| `GET /api/stats`, `GET /api/status` | Public numbers and health checks |
| `GET /api/sweep` | Charge running machines and stop the ones out of credit. Safe for anyone to call. |

Full walkthrough for agents: [`public/agents.md`](public/agents.md).

## Layout

```
app/          pages and API routes (Next.js app router)
components/   marketplace, machines, wallet, language picker
lib/          billing store, Akash launch, prices, orders, alerts, i18n
contracts/    VelvetPay.sol and its deployment record
scripts/      Akash smoke tests and the contract deploy script
tests/        checks for billing, sign-in, the store and sizing
public/       agent docs, example agent, translations
.github/      the five-minute billing sweep and manual Akash workflows
```

## What's next

The plan for the next round is in [`ROADMAP.md`](ROADMAP.md): vRAM, agent keys with a budget, and more.

## Security

Found something that could cost a user money? Please don't open a public issue. See [`SECURITY.md`](SECURITY.md).

## Contributing

Bug reports and pull requests are welcome. See [`CONTRIBUTING.md`](CONTRIBUTING.md).

## License

Velvet is released under the [GNU Affero General Public License v3.0](LICENSE). You can use, change and run it, including as a service. If you run a changed version for other people, you have to publish your changes under the same license.

The license covers the code. The Velvet name and logo aren't part of it, so please use your own for a fork.
