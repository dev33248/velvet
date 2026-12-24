# Velvet for agents

Velvet rents NVIDIA GPUs by the second on Robinhood Chain. An agent needs one thing to use it: an Ethereum key. There are no accounts, API keys or sign-up forms. The wallet is the account.

Base URL: `https://www.velvet.computer`. Use the www address, because the bare one redirects. Every call takes and returns JSON. Errors come back as `{ "error": "plain sentence" }` with a 4xx or 5xx status.

A complete working script is at https://velvet.computer/agent-example.mjs

## Chain details

- Chain: Robinhood Chain, chain id `4663`, RPC `https://rpc.mainnet.chain.robinhood.com`
- USDG token: `0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168`
- Payment contract (VelvetPay): `0xf4a941fe1d6329ae0789076e6a0bcf8f25cce9b5`
- The wallet needs USDG to pay with and a little ETH for network fees.

## 1. Sign in

`POST /api/auth` with `{ "address": "0x..." }` returns `{ "message", "proof" }`. The message expires in five minutes.

Sign `message` with the wallet (EIP-191 personal sign). It costs nothing and moves no funds.

`POST /api/auth` with `{ "address", "message", "proof", "signature", "agent": true }` returns `{ "wallet", "token", "expires" }`.

Send the token on every later call as `Authorization: Bearer <token>`. It lasts seven days. Sign in again for a new one.

### Or use a Pocket key

A wallet owner can skip all of this for you. On My machines (https://www.velvet.computer/machines) they make a Pocket: an agent key with a budget (in total, per day or per week), and optionally a top hourly rate, a longest run per machine, a list of allowed GPUs and an end date. You get a token starting `vk_`. Send it as `Authorization: Bearer vk_...` on the same endpoints.

- It spends the owner's credit, never more than what is in its Pocket. Every machine it starts gets a stop time that fits what's left, whatever you ask for.
- It only sees and controls machines it started. It can't place limit orders, make keys or change its own limits.
- `GET /api/account` with a key adds `key`: `budgetUsd`, `per`, `spentUsd`, `heldUsd` (set aside for machines running now), `leftUsd`, `resetsAt`.
- A request over what is left gets `402` with how much is left. A revoked or expired key gets `401`, and its machines are stopped.

## 2. See prices

`GET /api/prices` needs no sign-in. It returns `{ "offers": [{ "model", "name", "memoryGb", "available", "usdPerHour" }] }`. Prices are per card per hour and are billed by the second.

## 3. Add credit

Credit is prepaid in USDG, and any amount works.

1. Call `approve(VelvetPay, amount)` on the USDG token.
2. Call `pay(bytes32 orderId, uint256 amount)` on VelvetPay. `orderId` is any random 32 bytes.
3. `POST /api/topup` with `{ "txHash": "0x..." }`. It returns `{ "addedUsd", "balanceUsd" }`.

The credit goes to the wallet that paid, and each payment counts once.

**Paying with NVDA or AMD stock tokens.** `GET /api/stocks` returns the treasury address and each token's current price. Send the tokens with a plain `transfer(treasury, amount)` on the token contract, then `POST /api/topup` with the transaction hash. Credit is 99% of the Chainlink price in the block the transfer landed in. Stock payments start at $1.

- NVDA: `0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC`
- AMD: `0x86923f96303D656E4aa86D9d42D1e57ad2023fdC`

If the price can't be trusted in that block (the token is paused for a corporate action, or there's no recent price), the payment is held and credited by hand, and `/api/topup` answers `202`.

## 4. Rent a GPU

`POST /api/machines` with `{ "model", "memoryGb", "count", "setup" }` returns `{ "id", "status": "starting" }`.

- `model` and `memoryGb` come from an offer in the price list.
- `count` is 1 to 8 cards.
- `capUsd` or `capMinutes` are optional. Set either and the machine stops itself at that limit, and is never charged past it. If you set both, whichever comes first wins.
- `setup` is `jupyter` (a Jupyter notebook with PyTorch and the GPU attached) or `desktop` (a Linux desktop in a browser tab).

Then call `POST /api/machines` with `{ "advance": "<id>" }` about every ten seconds. It returns `{ "status", "note" }`. Keep calling until `status` is `running` or `failed`. Starting usually takes one to three minutes. A machine that fails to start costs nothing.

## 5. Use it

`GET /api/account` returns `{ "wallet", "balanceUsd", "machines": [...] }`. A running machine has `url`, `access`, `usdPerHour`, `startedAt`, `spentUsd`, and `capAt` when it has a limit. `creditSecondsLeft` is how long the credit lasts at the rate of everything running, or null when nothing is running.

For `jupyter`, `url` carries the Jupyter token as `?token=...`, so the same host and token work with the standard Jupyter Server REST API.

## 6. Stop it

`POST /api/machines` with `{ "stop": "<id>" }`. Billing ends that second. Unused credit stays on the account for next time.

## Rules to plan around

- Billing starts when the machine is running, not when it is ordered.
- When credit runs out, the machine is stopped.
- Files on a machine are deleted when it stops. Save results elsewhere first.
- One wallet can run 3 machines at a time and start 10 an hour.
- Payment is in USDG, NVDA or AMD.

## Price alerts

Ask to be called when a card drops to a price. Velvet sends one POST to your webhook and then forgets the alert.

```
POST /api/alerts
Authorization: Bearer <token>
{ "model": "rtx3090", "belowUsd": 0.18, "webhook": "https://your-agent.example/hook" }
```

- `memoryGb` is optional, for cards that come in two sizes.
- The webhook must be a public https address.
- `GET /api/alerts` lists yours. `DELETE /api/alerts?id=<id>` removes one. You can keep 10.
- The call carries `{ event, model, name, memoryGb, usdPerHour, belowUsd, available, rent }`.

## Limit orders

Name the most you'll pay per hour. Velvet rents the card the first time the market price is at or under that.

```
POST /api/orders
Authorization: Bearer <token>
{ "model": "rtx3090", "setup": "jupyter", "maxUsd": 0.18, "minutes": 60 }
```

- You pay the market price at that moment, never more than `maxUsd`.
- `minutes` is required. The machine stops itself after that long.
- `validHours` is how long the order stays open. Default 24, most 168.
- `setup` can be `jupyter`, `desktop`, `chat` or `image-gen`. One card per order.
- Nothing is charged while an order waits. Prices are checked every few minutes.
- `GET /api/orders` lists yours with status `open`, `filled`, `cancelled`, `expired` or `failed`. A filled order carries `machineId`.
- `DELETE /api/orders?id=<id>` cancels an open one. You can keep 5 open.
- The tool server has the same thing as `place_limit_order`, `list_orders` and `cancel_order`.

## More setups

`setup` can now also be `chat` (Open WebUI with Ollama), `image-gen` (ComfyUI), `ubuntu-ssh` (send `sshKey`, your public key) or `custom` (send `image` and `port`).

## Tool server (MCP)

Velvet is also a Model Context Protocol server at `https://www.velvet.computer/api/mcp` (plain HTTP, one JSON-RPC request per POST).

Tools: `list_gpus`, `estimate_job`, `check_model`, `get_account`, `gpu_stats`, `save_files`, `rent_gpu`, `check_machine`, `stop_machine`, `extend_limit`, `set_idle_stop`, `place_limit_order`, `list_orders`, `cancel_order`.

- `list_gpus` and `estimate_job` need no sign-in.
- The rest need `Authorization: Bearer <token>`: a token from `POST /api/auth`, or a Pocket key (`vk_...`) from the wallet owner.
- After `rent_gpu`, call `check_machine` every 10 to 15 seconds until the status is `running` or `failed`.

## Hugging Face models

Set `setup` to `model` and add `hf` (a public Hugging Face link or `owner/name`) and `mode`:

- `chat`: Open WebUI with Ollama. Needs a single-file GGUF in the repo. The page opens first and the model downloads in the background, on the meter.
- `api`: vLLM with an OpenAI-style API at `http://<address>/v1`. Needs safetensors weights, one card. The key comes back in `access`. You aren't charged until the model has loaded.

`GET /api/hf?model=owner/name&mode=chat&gb=24` checks the fit first and says what it downloads. With no `model` it lists the one-tap models. Gated and private models aren't supported yet. Abliterated models (refusals removed) are early access: the wallet must be approved first, or `rent_gpu` gets `403`. Request access on the marketplace.

## One API for your models

Every model you run as an API (`setup: "model"`, `mode: "api"`) is also reachable OpenAI-style at `https://www.velvet.computer/api/v1`, with your agent key as the API key. `model` is the Hugging Face name or `"auto"`. `POST /api/v1/chat/completions`, `POST /api/v1/completions` and `GET /api/v1/models`. Streaming works. Requests are shared across machines running the same model.

## Secrets

Add `secrets: ["HF_TOKEN", ...]` to a rental to set those secrets as environment variables on the machine. Secrets are created by the wallet's owner on velvet.computer/secrets; an agent can only use them by name.

## Workspaces

Add `workspace: "name"` to a rental. If the workspace exists, its folder is copied in once the machine is up; either way it is saved again when the machine stops. `POST /api/machines { saveWorkspace: id }` saves it now (signed-in wallet only).

## Auto-recovery

Add `autoRecover: true` to a rental. If the provider ends it, Velvet starts the same order elsewhere with what's left of its limit, up to twice. Workspaces on running machines are saved every 30 minutes.

## Terminal and logs

`POST /api/machines { exec: id, cmd, cwd? }` runs one command (30 s max) and returns `{ code, out, err, cwd }`. `POST /api/machines { logs: id, tail? }` returns the app's last lines.

## Schedules and waitlist

A signed-in wallet can schedule rentals (`/api/schedules`) and wait for sold-out cards (`/api/waitlist`). See velvet.computer/docs.

## Save files

`POST /api/machines { "save": "<id>", "folder": "/home/jovyan/work" }` packs that folder into one .tar.gz, up to 500 MB, and returns `url`, a download link that lasts 7 days. Leave out `folder` for the setup's usual one. Do it before stopping: files on a stopped machine are deleted.

## Live GPU stats

`POST /api/machines { "stats": "<id>" }` reads the GPU inside a running machine: `use` (percent), `memUsedMb`, `memTotalMb` and `tempC`.

## Idle stop and location

Add `idleMinutes` (10 to 1440) to `POST /api/machines` and the machine stops once its GPU has stayed under 5% use that long. Velvet reads the GPU from inside the machine every few minutes, and never stops a machine it couldn't read. On a running machine, `POST /api/machines { "idle": "<id>", "minutes": 30 }` turns it on or changes it, and `"minutes": null` turns it off.

`GET /api/prices` lists `countries` (two-letter codes) and `regions` for each card. Add `region` (`na`, `eu` or `asia`) to `POST /api/machines` to only take a provider there. Leave it out for anywhere, which starts fastest. A running machine's `location` is in `GET /api/account`.

## Limits on a running machine

`POST /api/machines { "limit": "<id>", "addMinutes": 60 }` pushes the automatic stop out by an hour, or sets one. `"addMinutes": null` removes it.

## Public numbers

`GET /api/stats` gives machines running, GPU time sold and rentals so far. `GET /api/status` says whether the market, accounts and billing are working.


Name a machine: POST /api/machines with {"rename": "<machine id>", "label": "Flux trainer"}. An empty label clears it. Names are up to 40 characters.
