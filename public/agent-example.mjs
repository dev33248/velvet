// Rent a GPU on Velvet with nothing but a wallet key. No browser, no account.
//
//   npm install viem
//   PRIVATE_KEY=0x... node agent-example.mjs
//
// Optional: TOPUP_USD=1 pays in that much USDG first. GPU=rtx3090 picks the card.
// The wallet needs USDG to pay with and a little ETH for fees, both on Robinhood Chain.
import { createPublicClient, createWalletClient, defineChain, http, parseUnits, toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const VELVET = "https://www.velvet.computer";
const USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
const VELVET_PAY = "0xf4a941fe1d6329ae0789076e6a0bcf8f25cce9b5";
const chain = defineChain({
  id: 4663,
  name: "Robinhood Chain",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.mainnet.chain.robinhood.com"] } },
});
const abi = [
  { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ name: "spender", type: "address" }, { name: "amount", type: "uint256" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "pay", stateMutability: "nonpayable", inputs: [{ name: "orderId", type: "bytes32" }, { name: "amount", type: "uint256" }], outputs: [] },
];

const account = privateKeyToAccount(process.env.PRIVATE_KEY);
const wallet = createWalletClient({ account, chain, transport: http() });
const reader = createPublicClient({ chain, transport: http() });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let token = "";
async function call(path, body) {
  const res = await fetch(VELVET + path, {
    method: body ? "POST" : "GET",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path} ${res.status}: ${data.error ?? "failed"}`);
  return data;
}

// 1. Sign in. Signing the message is free and moves no funds.
const { message, proof } = await call("/api/auth", { address: account.address });
const signature = await account.signMessage({ message });
({ token } = await call("/api/auth", { address: account.address, message, proof, signature, agent: true }));
console.log("signed in as", account.address);

// 2. Look at the market and pick a card.
const { offers } = await call("/api/prices");
const offer = offers.find((o) => o.model === (process.env.GPU ?? "rtx3090")) ?? offers[0];
console.log(`picked ${offer.name}, ${offer.memoryGb} GB, $${offer.usdPerHour} an hour`);

// 3. Add credit: approve USDG, pay the contract, then tell Velvet the transaction.
const topup = Number(process.env.TOPUP_USD ?? 0);
if (topup > 0) {
  const decimals = await reader.readContract({ address: USDG, abi, functionName: "decimals" });
  const amount = parseUnits(topup.toFixed(2), decimals);
  const orderId = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const approve = await wallet.writeContract({ address: USDG, abi, functionName: "approve", args: [VELVET_PAY, amount] });
  await reader.waitForTransactionReceipt({ hash: approve });
  const txHash = await wallet.writeContract({ address: VELVET_PAY, abi, functionName: "pay", args: [orderId, amount] });
  await reader.waitForTransactionReceipt({ hash: txHash });
  const paid = await call("/api/topup", { txHash });
  console.log(`added $${paid.addedUsd}, credit is now $${paid.balanceUsd}`);
}
const { balanceUsd } = await call("/api/account");
if (balanceUsd <= 0) {
  console.log("no credit yet. Run again with TOPUP_USD=1 to add some.");
  process.exit(0);
}

// 4. Rent it, then nudge the order along until the machine is up.
const { id } = await call("/api/machines", { model: offer.model, memoryGb: offer.memoryGb, count: 1, setup: "jupyter" });
let status = "starting";
while (status === "starting") {
  await sleep(10_000);
  ({ status } = await call("/api/machines", { advance: id }));
  console.log("machine is", status);
}
if (status !== "running") throw new Error("the machine didn't start, and nothing was charged");

// 5. Use it. The link carries the Jupyter token.
const machine = (await call("/api/account")).machines.find((m) => m.id === id);
console.log("ready at", machine.url);

// ...do the work here...

// 6. Stop it. Billing ends the second it stops, and unused credit stays on the account.
await call("/api/machines", { stop: id });
console.log("stopped");
