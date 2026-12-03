# Velvet

Yield in. Compute out.

Velvet rents GPUs through a chat. You say what you want to run, Velvet picks the GPU, prices it from the live Akash market, and you pay in USDG on Robinhood Chain.

## What works today

- Landing page, marketplace, order form, My machines, and an optional chat helper.
- Live GPU prices from Akash with Velvet's markup.
- The billing backend: wallet sign-in, a credit balance per wallet, per-second charging, stop, limits per wallet, and a sweep that stops machines when credit runs out. Tested against a real Postgres engine.
- Top-up confirmation: reads a USDG payment from the chain and credits whoever paid, once.
- `contracts/VelvetPay.sol`, the payment contract.

## Not built yet

- Launching a real machine on Akash and closing it. `scripts/akash-smoke.ts` is the first test of that.
- Paying with NVDA and AMD.
- vRAM deposits and yield.

`LAUNCH_MODE` is `off` by default, so nobody can be charged for a machine that doesn't exist. `dry` starts the billing clock with no real GPU and is for testing with test credit only.

## Backend routes

| Route | What it does |
|---|---|
| `POST /api/auth` | Wallet sign-in by signed message |
| `GET /api/account` | Balance and machines for the signed-in wallet |
| `POST /api/topup` | Turns a confirmed USDG payment into credit |
| `POST /api/machines` | Start a machine, or stop one |
| `GET /api/sweep` | Charge running machines, stop the ones out of credit. Safe for anyone to call. |
| `POST /api/ops` | Operator only: add test or goodwill credit |

## Run it

```
npm install
npm run dev     # http://localhost:3000
npm test        # sizing, pricing and guardrail checks
```

## Settings

Copy `.env.example` to `.env.local`. On Vercel, add the same names under Project Settings, Environment Variables. Never commit real keys.

| Name | What it does |
|---|---|
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Friendlier wording in chat. Optional. |
| `VELVET_MARKUP` | Multiplier on Akash's price. Default 1.25. |
| `VELVET_MIN_ORDER_USD` | Smallest order. Default 0, pay as you go. |
| `DATABASE_URL` | Postgres connection. Added by Vercel when you connect a Neon database. |
| `SESSION_SECRET`, `CRON_SECRET` | Two long random strings. One signs logins, one guards the operator routes. |
| `LAUNCH_MODE` | `off` or `dry`. See above. |
| `NEXT_PUBLIC_PAYMENTS_LIVE` | 1 turns the pay button on. |
| `NEXT_PUBLIC_CHAIN_ID`, `NEXT_PUBLIC_RPC_URL` | Robinhood Chain details. |
| `NEXT_PUBLIC_USDG_ADDRESS` | USDG token address. |
| `NEXT_PUBLIC_VELVETPAY_ADDRESS` | Deployed `VelvetPay` address. |

## Layout

- `app/` pages and the `/api/chat` route
- `components/` chat window, pay window, logo
- `lib/` catalog, live prices, sizing rules, guardrails, Gemini wording
- `contracts/` the payment contract
- `tests/` checks for the sizing and pricing rules
