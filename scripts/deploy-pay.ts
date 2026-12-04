// Deploys VelvetPay to Robinhood Chain and checks what landed.
//
// Run:  DEPLOYER_PRIVATE_KEY=0x... npm run deploy:pay
// TREASURY is where customer payments go. Leave it empty to use the deployer
// wallet for now; the owner can change it later with setTreasury.
// Set DRY=1 to compile and estimate only, without sending anything.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createPublicClient, createWalletClient, defineChain, encodeDeployData, formatEther, getAddress, http, isAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const solc = createRequire(import.meta.url)("solc");

const CHAIN_ID = Number(process.env.CHAIN_ID || 4663);
const RPC = process.env.RPC_URL || "https://rpc.mainnet.chain.robinhood.com";
const USDG = process.env.USDG_ADDRESS || "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
const log = (step: string, detail: unknown = "") => console.log(`[${step}]`, detail);

function compile() {
  const source = readFileSync(new URL("../contracts/VelvetPay.sol", import.meta.url), "utf8");
  const out = JSON.parse(
    solc.compile(
      JSON.stringify({
        language: "Solidity",
        sources: { "VelvetPay.sol": { content: source } },
        settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "paris", outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } },
      }),
    ),
  );
  const errors = (out.errors ?? []).filter((e: { severity: string }) => e.severity === "error");
  if (errors.length) throw new Error(errors.map((e: { formattedMessage: string }) => e.formattedMessage).join("\n"));
  const c = out.contracts["VelvetPay.sol"].VelvetPay;
  return { abi: c.abi, bytecode: `0x${c.evm.bytecode.object}` as `0x${string}`, version: solc.version() as string };
}

async function main() {
  const { abi, bytecode, version } = compile();
  log("compiled", `${(bytecode.length - 2) / 2} bytes with solc ${version}`);

  const key = process.env.DEPLOYER_PRIVATE_KEY;
  if (!key) throw new Error("DEPLOYER_PRIVATE_KEY is not set.");
  const account = privateKeyToAccount((key.startsWith("0x") ? key : `0x${key}`) as `0x${string}`);
  const treasury = process.env.TREASURY ? process.env.TREASURY.trim() : account.address;
  if (!isAddress(treasury) || !isAddress(USDG)) throw new Error("TREASURY or USDG_ADDRESS isn't a valid address.");

  const chain = defineChain({ id: CHAIN_ID, name: "Robinhood Chain", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
  const reader = createPublicClient({ chain, transport: http(RPC) });
  if ((await reader.getChainId()) !== CHAIN_ID) throw new Error(`The RPC isn't chain ${CHAIN_ID}.`);

  // Make sure the token really is USDG before pointing a payment contract at it.
  const erc20 = [
    { type: "function", name: "symbol", stateMutability: "view", inputs: [], outputs: [{ type: "string" }] },
    { type: "function", name: "decimals", stateMutability: "view", inputs: [], outputs: [{ type: "uint8" }] },
  ] as const;
  const [symbol, decimals] = await Promise.all([
    reader.readContract({ address: getAddress(USDG), abi: erc20, functionName: "symbol" }),
    reader.readContract({ address: getAddress(USDG), abi: erc20, functionName: "decimals" }),
  ]);
  log("token", `${symbol}, ${decimals} decimals, at ${getAddress(USDG)}`);
  if (!/usdg/i.test(symbol)) throw new Error(`The token at USDG_ADDRESS calls itself ${symbol}, not USDG.`);

  const balance = await reader.getBalance({ address: account.address });
  const data = encodeDeployData({ abi, bytecode, args: [getAddress(USDG), getAddress(treasury)] });
  const gas = await reader.estimateGas({ account: account.address, data });
  const gasPrice = await reader.getGasPrice();
  log("deployer", `${account.address} holds ${formatEther(balance)} ETH`);
  log("treasury", getAddress(treasury));
  log("cost", `about ${formatEther(gas * gasPrice)} ETH (${gas} gas)`);
  if (process.env.DRY === "1") return log("result", "DRY RUN, nothing sent");
  if (balance < gas * gasPrice * 2n) throw new Error("The deployer doesn't hold enough ETH for the deploy.");

  const wallet = createWalletClient({ account, chain, transport: http(RPC) });
  const hash = await wallet.sendTransaction({ data, gas: (gas * 12n) / 10n });
  log("sent", hash);
  const receipt = await reader.waitForTransactionReceipt({ hash, timeout: 180_000 });
  if (receipt.status !== "success" || !receipt.contractAddress) throw new Error("The deploy transaction failed.");
  const address = receipt.contractAddress;

  const read = (functionName: string) => reader.readContract({ address, abi, functionName }) as Promise<string>;
  const [gotUsdg, gotTreasury, gotOwner] = await Promise.all([read("usdg"), read("treasury"), read("owner")]);
  if (getAddress(gotUsdg) !== getAddress(USDG) || getAddress(gotTreasury) !== getAddress(treasury) || getAddress(gotOwner) !== account.address)
    throw new Error(`Deployed at ${address}, but its settings don't match what was sent.`);
  log("checked", `usdg, treasury and owner all read back correctly`);

  // Two dry calls that must fail in the right way: a zero payment, and a
  // payment from a wallet that hasn't approved any USDG.
  const order = `0x${"11".repeat(32)}` as `0x${string}`;
  const fails = async (amount: bigint) =>
    reader.simulateContract({ address, abi, functionName: "pay", args: [order, amount], account: account.address }).then(
      () => "went through",
      (e) => (/ZeroAmount/.test(String(e)) ? "ZeroAmount" : /TransferFailed|allowance|revert/i.test(String(e)) ? "refused" : `unknown: ${String(e).slice(0, 120)}`),
    );
  const [zero, unapproved] = [await fails(0n), await fails(1n)];
  log("dry calls", `zero payment: ${zero}, unapproved payment: ${unapproved}`);
  if (zero !== "ZeroAmount" || unapproved !== "refused") throw new Error(`Deployed at ${address}, but the dry calls didn't behave as expected.`);
  log("result", `PASS VelvetPay ${address} block ${receipt.blockNumber}`);
}

main().then(
  () => process.exit(0),
  (e) => {
    log("result", `FAIL: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  },
);
