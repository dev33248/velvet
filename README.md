# Velvet

Yield in. Compute out.

Velvet rents GPUs through a chat. You say what you want to run, Velvet picks the GPU, prices it from the live Akash market, and you pay in USDG on Robinhood Chain.

## What works today

- Landing page and chat window.
- Chat recommender: reads the request, works out how much GPU memory it needs, picks the cheapest card on Akash that fits, and prices it with Velvet's markup. Prices come live from Akash's public price list.
- Guardrails: refuses mining, attacks and fake images of real people.
- Gemini (optional) only rewrites the explanation. It can't change the GPU, count or price.
- Pay window and `contracts/VelvetPay.sol`. Payments are switched off until the settings below are filled in.

## Not built yet

- Launching the machine on Akash after payment, and returning the link.
- Closing machines when the paid time ends, and refunds.
- Per-wallet spending caps.
- vRAM credits and the yield feature.

Keep `NEXT_PUBLIC_PAYMENTS_LIVE=0` until the launch step exists, so nobody can pay for a machine they won't get.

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
