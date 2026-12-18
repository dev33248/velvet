// Deploys VelvetEarn to Robinhood Chain, adds its tiers and checks what landed.
//
// Run:  DEPLOYER_PRIVATE_KEY=0x... npm run deploy:earn
// OWNER is who may add, cap and close tiers. Leave it empty to use the deployer wallet.
// CAPS sets each tier's first cap in whole dollars, in order, e.g. CAPS=500,100.
// Set DRY=1 to compile and estimate only, without sending anything.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createPublicClient, createWalletClient, defineChain, encodeDeployData, formatEther, getAddress, http, isAddress, parseUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { EARN_TIERS } from "../lib/earn";

const solc = createRequire(import.meta.url)("solc");

const CHAIN_ID = Number(process.env.CHAIN_ID || 4663);
const RPC = process.env.RPC_URL || "https://rpc.mainnet.chain.robinhood.com";
const USDG = process.env.USDG_ADDRESS || "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
// Small on purpose: the first deposits are our own.
const CAPS = (process.env.CAPS || "500,100").split(",").map((x) => Number(x.trim()));
const log = (step: string, detail: unknown = "") => console.log(`[${step}]`, detail);

function compile() {
  const source = readFileSync(new URL("../contracts/VelvetEarn.sol", import.meta.url), "utf8");
  const out = JSON.parse(
    solc.compile(
      JSON.stringify({
        language: "Solidity",
        sources: { "VelvetEarn.sol": { content: source } },
        settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "paris", outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } },
      }),
    ),
  );
  const errors = (out.errors ?? []).filter((e: { severity: string }) => e.severity === "error");
  if (errors.length) throw new Error(errors.map((e: { formattedMessage: string }) => e.formattedMessage).join("\n"));
  const c = out.contracts["VelvetEarn.sol"].VelvetEarn;
  return { abi: c.abi, bytecode: `0x${c.evm.bytecode.object}` as `0x${string}`, version: solc.version() as string };
}

async function main() {
  const { abi, bytecode, version } = compile();
  log("compiled", `${(bytecode.length - 2) / 2} bytes with solc ${version}`);
  if (CAPS.length !== EARN_TIERS.length || CAPS.some((c) => !(c > 0))) throw new Error(`CAPS needs ${EARN_TIERS.length} positive numbers, one per tier.`);

  const key = process.env.DEPLOYER_PRIVATE_KEY;
  if (!key) throw new Error("DEPLOYER_PRIVATE_KEY is not set.");
  const account = privateKeyToAccount((key.startsWith("0x") ? key : `0x${key}`) as `0x${string}`);
  const owner = process.env.OWNER ? process.env.OWNER.trim() : account.address;
  if (!isAddress(owner) || !isAddress(USDG)) throw new Error("OWNER or USDG_ADDRESS isn't a valid address.");
  // The deployer adds the tiers, so it has to be the owner at deploy. Hand over afterwards with proposeOwner.
  if (getAddress(owner) !== account.address) throw new Error("Deploy with OWNER empty, then move ownership with proposeOwner and acceptOwner.");

  const chain = defineChain({ id: CHAIN_ID, name: "Robinhood Chain", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
  const reader = createPublicClient({ chain, transport: http(RPC) });
  if ((await reader.getChainId()) !== CHAIN_ID) throw new Error(`The RPC isn't chain ${CHAIN_ID}.`);

  const erc20 = [
    { type: "function", name: "symbol", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
    { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
  ] as const;
  const vault = [
    { type: "function", name: "asset", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
    { type: "function", name: "convertToAssets", stateMutability: "view", inputs: [{ type: "uint256" }], outputs: [{ type: "uint256" }] },
    { type: "function", name: "convertToShares", stateMutability: "view", inputs: [{ type: "uint256" }], outputs: [{ type: "uint256" }] },
    { type: "function", name: "previewWithdraw", stateMutability: "view", inputs: [{ type: "uint256" }], outputs: [{ type: "uint256" }] },
  ] as const;
  const [symbol, decimals] = await Promise.all([
    reader.readContract({ address: getAddress(USDG), abi: erc20, functionName: "symbol" }),
    reader.readContract({ address: getAddress(USDG), abi: erc20, functionName: "decimals" }),
  ]);
  log("token", `${symbol}, ${decimals} decimals, at ${getAddress(USDG)}`);
  if (!/usdg/i.test(symbol) || decimals !== 6) throw new Error(`The token at USDG_ADDRESS is ${symbol} with ${decimals} decimals, not USDG with 6.`);

  // Every vault must take USDG and answer the questions the contract will ask it.
  for (const t of EARN_TIERS) {
    const [asset, perShare, shares, up] = await Promise.all([
      reader.readContract({ address: t.vault, abi: vault, functionName: "asset" }),
      reader.readContract({ address: t.vault, abi: vault, functionName: "convertToAssets", args: [10n ** 18n] }),
      reader.readContract({ address: t.vault, abi: vault, functionName: "convertToShares", args: [1_000_000n] }),
      reader.readContract({ address: t.vault, abi: vault, functionName: "previewWithdraw", args: [1_000_000n] }),
    ]);
    if (getAddress(asset) !== getAddress(USDG)) throw new Error(`${t.name}: the vault at ${t.vault} doesn't hold USDG.`);
    if (perShare === 0n || shares === 0n || up < shares) throw new Error(`${t.name}: the vault's share maths looks wrong.`);
    log(`tier ${t.id}`, `${t.name}, vault ${t.vault}, cap $${CAPS[t.id]}`);
  }

  const balance = await reader.getBalance({ address: account.address });
  const data = encodeDeployData({ abi, bytecode, args: [getAddress(USDG), account.address] });
  const gas = await reader.estimateGas({ account: account.address, data });
  const gasPrice = await reader.getGasPrice();
  log("deployer", `${account.address} holds ${formatEther(balance)} ETH`);
  log("cost", `about ${formatEther(gas * gasPrice)} ETH for the deploy (${gas} gas), plus a little for adding each tier`);
  if (process.env.DRY === "1") return log("result", "DRY RUN, nothing sent");
  if (balance < gas * gasPrice * 3n) throw new Error("The deployer doesn't hold enough ETH for the deploy.");

  const wallet = createWalletClient({ account, chain, transport: http(RPC) });
  const hash = await wallet.sendTransaction({ data, gas: (gas * 12n) / 10n });
  log("sent", hash);
  const receipt = await reader.waitForTransactionReceipt({ hash, timeout: 180_000 });
  if (receipt.status !== "success" || !receipt.contractAddress) throw new Error("The deploy transaction failed.");
  const address = receipt.contractAddress;

  for (const t of EARN_TIERS) {
    const h = await wallet.writeContract({ address, abi, functionName: "addTier", args: [t.vault, parseUnits(String(CAPS[t.id]), 6)] });
    const r = await reader.waitForTransactionReceipt({ hash: h, timeout: 180_000 });
    if (r.status !== "success") throw new Error(`Deployed at ${address}, but adding the ${t.name} tier failed.`);
  }

  const gotOwner = (await reader.readContract({ address, abi, functionName: "owner" })) as string;
  const count = (await reader.readContract({ address, abi, functionName: "tierCount" })) as bigint;
  if (getAddress(gotOwner) !== account.address || Number(count) !== EARN_TIERS.length) throw new Error(`Deployed at ${address}, but its settings don't match what was sent.`);
  for (const t of EARN_TIERS) {
    const got = (await reader.readContract({ address, abi, functionName: "tiers", args: [BigInt(t.id)] })) as [string, bigint, bigint, boolean];
    if (getAddress(got[0]) !== getAddress(t.vault) || got[1] !== parseUnits(String(CAPS[t.id]), 6) || got[2] !== 0n || !got[3]) throw new Error(`Deployed at ${address}, but tier ${t.id} read back wrong.`);
  }
  log("checked", "owner and every tier read back correctly");

  // Dry calls that must fail in the right way: nothing deposited, and a deposit nobody approved.
  const tries = async (functionName: string, args: unknown[]) =>
    reader.simulateContract({ address, abi, functionName, args, account: account.address }).then(
      () => "went through",
      (e) => (/ZeroAmount/.test(String(e)) ? "ZeroAmount" : /OverCap/.test(String(e)) ? "OverCap" : /TransferFailed|allowance|revert/i.test(String(e)) ? "refused" : `unknown: ${String(e).slice(0, 120)}`),
    );
  const [zero, unapproved, over, empty] = [await tries("deposit", [0n, 0n]), await tries("deposit", [0n, 1n]), await tries("deposit", [0n, parseUnits(String(CAPS[0] + 1), 6)]), await tries("withdrawAll", [0n, account.address])];
  log("dry calls", `zero: ${zero}, unapproved: ${unapproved}, over the cap: ${over}, nothing to withdraw: ${empty}`);
  if (zero !== "ZeroAmount" || unapproved !== "refused" || over !== "OverCap" || empty !== "ZeroAmount") throw new Error(`Deployed at ${address}, but the dry calls didn't behave as expected.`);
  log("result", `PASS VelvetEarn ${address} block ${receipt.blockNumber}`);
}

main().then(
  () => process.exit(0),
  (e) => {
    log("result", `FAIL: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  },
);
