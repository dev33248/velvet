// Run with a local chain: npm i --legacy-peer-deps tevm, then npx tsx --test contracts/test/earn.test.ts
// Kept out of "npm test" because tevm is not one of the site's dependencies.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createMemoryClient } from "tevm";
import { parseUnits, type Abi } from "viem";

const solc = createRequire(import.meta.url)("solc");
const R = new URL("../", import.meta.url).pathname;
const out = JSON.parse(solc.compile(JSON.stringify({ language: "Solidity", sources: { "VelvetEarn.sol": { content: readFileSync(R + "VelvetEarn.sol", "utf8") }, "Mocks.sol": { content: readFileSync(R + "test/Mocks.sol", "utf8") } }, settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "paris", outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } } })));
const bad = (out.errors ?? []).filter((e: any) => e.severity === "error");
if (bad.length) throw new Error(bad.map((e: any) => e.formattedMessage).join("\n"));
const art = (f: string, n: string) => ({ abi: out.contracts[f][n].abi as Abi, bytecode: ("0x" + out.contracts[f][n].evm.bytecode.object) as `0x${string}` });
const EARN = art("VelvetEarn.sol", "VelvetEarn"), USDG = art("Mocks.sol", "MockUSDG"), VAULT = art("Mocks.sol", "MockVault");

const A = (n: number) => ("0x" + n.toString(16).padStart(40, "0")) as `0x${string}`;
const OWNER = A(0xa11ce), ANN = A(0xb0b), BEN = A(0xc0de), EVE = A(0xe7e), RAM = A(0x7a3);
const u = (n: string) => parseUnits(n, 6);

async function world() {
  const c = createMemoryClient();
  for (const a of [OWNER, ANN, BEN, EVE, RAM]) await c.setBalance({ address: a, value: 10n ** 20n });
  const dep = async (a: { abi: Abi; bytecode: `0x${string}` }, args: unknown[] = []) => {
    const r = await c.tevmDeploy({ abi: a.abi, bytecode: a.bytecode, args, from: OWNER, addToBlockchain: true } as any);
    if (r.errors?.length) throw new Error(JSON.stringify(r.errors));
    return r.createdAddress as `0x${string}`;
  };
  const usdg = await dep(USDG), vault = await dep(VAULT, [usdg]), vault2 = await dep(VAULT, [usdg]), earn = await dep(EARN, [usdg, OWNER]);
  const send = async (from: string, to: string, abi: Abi, functionName: string, args: unknown[] = []) => {
    const r = await c.tevmContract({ from, to, abi, functionName, args, addToBlockchain: true, throwOnFail: false } as any);
    return r.errors?.length ? { ok: false as const, why: String((r.errors[0] as any)?.name ?? "") + " " + String((r.errors[0] as any)?.message ?? "") } : { ok: true as const, data: r.data };
  };
  const read = async (to: string, abi: Abi, functionName: string, args: unknown[] = []) => (await c.tevmContract({ to, abi, functionName, args, throwOnFail: true } as any)).data as any;
  const must = async (...a: Parameters<typeof send>) => { const r = await send(...a); assert.ok(r.ok, `${a[3]} failed: ${(r as any).why}`); return r; };
  const fails = async (name: string, ...a: Parameters<typeof send>) => { const r = await send(...a); assert.ok(!r.ok, `${a[3]} should have failed`); assert.match((r as any).why, new RegExp(name), `${a[3]}: wanted ${name}, got ${(r as any).why}`); };
  const bal = (who: string) => read(usdg, USDG.abi, "balanceOf", [who]) as Promise<bigint>;
  for (const p of [ANN, BEN, EVE]) { await must(OWNER, usdg, USDG.abi, "mint", [p, u("10000")]); await must(p, usdg, USDG.abi, "approve", [earn, 2n ** 255n]); }
  await must(OWNER, earn, EARN.abi, "addTier", [vault, u("5000")]);
  // interest: USDG lands in the vault without new shares
  const interest = (v: string, a: string) => must(OWNER, usdg, USDG.abi, "mint", [v, u(a)]);
  return { c, usdg, vault, vault2, earn, send, read, must, fails, bal, interest };
}

test("deposit, earn, withdraw everything", async () => {
  const w = await world();
  await w.must(ANN, w.earn, EARN.abi, "deposit", [0n, u("1000")]);
  assert.equal(await w.bal(ANN), u("9000"));
  assert.equal(await w.bal(w.earn), 0n, "the contract keeps no USDG");
  assert.equal(await w.read(w.earn, EARN.abi, "valueOf", [0n, ANN]), u("1000"));
  await w.interest(w.vault, "50");
  assert.equal(await w.read(w.earn, EARN.abi, "interestOf", [0n, ANN]), u("50"));
  await w.must(ANN, w.earn, EARN.abi, "withdrawAll", [0n, ANN]);
  assert.equal(await w.bal(ANN), u("10050"));
  const [shares, principal] = await w.read(w.earn, EARN.abi, "positions", [0n, ANN]);
  assert.equal(shares, 0n); assert.equal(principal, 0n);
  assert.equal((await w.read(w.earn, EARN.abi, "tiers", [0n]))[2], 0n, "tier principal back to zero");
});

test("two people share interest by size and can't touch each other", async () => {
  const w = await world();
  await w.must(ANN, w.earn, EARN.abi, "deposit", [0n, u("1000")]);
  await w.must(BEN, w.earn, EARN.abi, "deposit", [0n, u("3000")]);
  await w.interest(w.vault, "400");
  assert.equal(await w.read(w.earn, EARN.abi, "interestOf", [0n, ANN]), u("100"));
  assert.equal(await w.read(w.earn, EARN.abi, "interestOf", [0n, BEN]), u("300"));
  await w.fails("TooMuch", ANN, w.earn, EARN.abi, "withdraw", [0n, u("1200"), ANN]);
  await w.fails("ZeroAmount", EVE, w.earn, EARN.abi, "withdrawAll", [0n, EVE]);
  await w.must(ANN, w.earn, EARN.abi, "withdrawAll", [0n, ANN]);
  assert.equal(await w.bal(ANN), u("10100"));
  assert.equal(await w.read(w.earn, EARN.abi, "valueOf", [0n, BEN]), u("3300"), "Ben is untouched");
});

test("a partial withdrawal keeps deposit and interest in proportion", async () => {
  const w = await world();
  await w.must(ANN, w.earn, EARN.abi, "deposit", [0n, u("1000")]);
  await w.interest(w.vault, "100");
  await w.must(ANN, w.earn, EARN.abi, "withdraw", [0n, u("550"), ANN]);
  assert.equal(await w.bal(ANN), u("9550"));
  const [, principal] = await w.read(w.earn, EARN.abi, "positions", [0n, ANN]);
  assert.equal(principal, u("500"));
  assert.equal(await w.read(w.earn, EARN.abi, "interestOf", [0n, ANN]), u("50"));
});

test("taking interest leaves the deposit whole", async () => {
  const w = await world();
  await w.must(ANN, w.earn, EARN.abi, "deposit", [0n, u("1000")]);
  await w.fails("ZeroAmount", ANN, w.earn, EARN.abi, "takeInterest", [0n, ANN]);
  await w.interest(w.vault, "80");
  await w.must(ANN, w.earn, EARN.abi, "takeInterest", [0n, ANN]);
  const got = (await w.bal(ANN)) - u("9000");
  assert.ok(got <= u("80") && got >= u("80") - 2n, `took ${got}`);
  assert.ok((await w.read(w.earn, EARN.abi, "valueOf", [0n, ANN])) >= u("1000"), "deposit still fully backed");
  assert.equal((await w.read(w.earn, EARN.abi, "positions", [0n, ANN]))[1], u("1000"));
});

test("a collector takes interest only when allowed, and never the deposit", async () => {
  const w = await world();
  await w.must(ANN, w.earn, EARN.abi, "deposit", [0n, u("1000")]);
  await w.interest(w.vault, "60");
  await w.fails("NotAllowed", RAM, w.earn, EARN.abi, "collectInterest", [0n, ANN, RAM]);
  await w.must(ANN, w.earn, EARN.abi, "setCollector", [RAM, true]);
  await w.must(RAM, w.earn, EARN.abi, "collectInterest", [0n, ANN, RAM]);
  assert.ok((await w.bal(RAM)) <= u("60") && (await w.bal(RAM)) >= u("60") - 2n);
  await w.fails("ZeroAmount", RAM, w.earn, EARN.abi, "collectInterest", [0n, ANN, RAM]);
  assert.ok((await w.read(w.earn, EARN.abi, "valueOf", [0n, ANN])) >= u("1000"));
  await w.must(ANN, w.earn, EARN.abi, "setCollector", [RAM, false]);
  await w.interest(w.vault, "10");
  await w.fails("NotAllowed", RAM, w.earn, EARN.abi, "collectInterest", [0n, ANN, RAM]);
});

test("a vault loss is the depositor's loss, shared by size, and nothing is stuck", async () => {
  const w = await world();
  await w.must(ANN, w.earn, EARN.abi, "deposit", [0n, u("1000")]);
  await w.must(BEN, w.earn, EARN.abi, "deposit", [0n, u("1000")]);
  await w.must(OWNER, w.vault, VAULT.abi, "lend", [u("400")]);
  await w.must(OWNER, w.vault, VAULT.abi, "lose", [u("400")]);
  assert.equal(await w.read(w.earn, EARN.abi, "interestOf", [0n, ANN]), 0n);
  assert.equal(await w.read(w.earn, EARN.abi, "valueOf", [0n, ANN]), u("800"));
  await w.fails("ZeroAmount", ANN, w.earn, EARN.abi, "takeInterest", [0n, ANN]);
  await w.must(ANN, w.earn, EARN.abi, "withdrawAll", [0n, ANN]);
  await w.must(BEN, w.earn, EARN.abi, "withdrawAll", [0n, BEN]);
  assert.equal(await w.bal(ANN), u("9800")); assert.equal(await w.bal(BEN), u("9800"));
  assert.equal((await w.read(w.earn, EARN.abi, "tiers", [0n]))[2], 0n);
});

test("when the vault is lent out, a withdrawal waits and then goes through", async () => {
  const w = await world();
  await w.must(ANN, w.earn, EARN.abi, "deposit", [0n, u("1000")]);
  await w.must(OWNER, w.vault, VAULT.abi, "lend", [u("900")]);
  assert.equal(await w.read(w.earn, EARN.abi, "withdrawableNow", [0n, ANN]), u("100"));
  const r = await w.send(ANN, w.earn, EARN.abi, "withdrawAll", [0n, ANN]);
  assert.ok(!r.ok, "can't pay out cash the vault doesn't have");
  assert.equal((await w.read(w.earn, EARN.abi, "positions", [0n, ANN]))[0] > 0n, true, "the failed try changed nothing");
  await w.must(ANN, w.earn, EARN.abi, "withdraw", [0n, u("100"), ANN]);
  await w.must(OWNER, w.usdg, USDG.abi, "mint", [w.vault, u("900")]);
  await w.must(OWNER, w.vault, VAULT.abi, "lose", [u("900")]); // repaid: the debt becomes cash
  await w.must(ANN, w.earn, EARN.abi, "withdrawAll", [0n, ANN]);
  assert.equal(await w.bal(ANN), u("10000"));
});

test("caps, closing a tier, and what the owner can't do", async () => {
  const w = await world();
  await w.fails("OverCap", ANN, w.earn, EARN.abi, "deposit", [0n, u("5001")]);
  await w.must(ANN, w.earn, EARN.abi, "deposit", [0n, u("4000")]);
  await w.fails("OverCap", BEN, w.earn, EARN.abi, "deposit", [0n, u("1001")]);
  await w.fails("NotOwner", EVE, w.earn, EARN.abi, "setTier", [0n, u("1"), false]);
  await w.fails("NotOwner", EVE, w.earn, EARN.abi, "addTier", [w.vault2, u("1")]);
  await w.must(OWNER, w.earn, EARN.abi, "setTier", [0n, 0n, false]);
  await w.fails("Closed", BEN, w.earn, EARN.abi, "deposit", [0n, u("10")]);
  await w.must(ANN, w.earn, EARN.abi, "withdrawAll", [0n, ANN]);
  assert.equal(await w.bal(ANN), u("10000"), "a closed tier still pays out");
  await w.fails("NoTier", ANN, w.earn, EARN.abi, "deposit", [7n, u("10")]);
  await w.fails("ZeroAmount", ANN, w.earn, EARN.abi, "deposit", [0n, 0n]);
  const names = EARN.abi.filter((x: any) => x.type === "function" && x.stateMutability !== "view").map((x: any) => x.name).sort();
  assert.deepEqual(names, ["acceptOwner", "addTier", "collectInterest", "deposit", "proposeOwner", "setCollector", "setTier", "takeInterest", "withdraw", "withdrawAll"], "no other way to move money");
});

test("tiers are kept apart, and ownership moves in two steps", async () => {
  const w = await world();
  await w.must(OWNER, w.earn, EARN.abi, "addTier", [w.vault2, u("5000")]);
  await w.must(ANN, w.earn, EARN.abi, "deposit", [0n, u("1000")]);
  await w.must(ANN, w.earn, EARN.abi, "deposit", [1n, u("2000")]);
  await w.interest(w.vault2, "200");
  assert.equal(await w.read(w.earn, EARN.abi, "interestOf", [0n, ANN]), 0n);
  assert.equal(await w.read(w.earn, EARN.abi, "interestOf", [1n, ANN]), u("200"));
  await w.must(OWNER, w.earn, EARN.abi, "proposeOwner", [BEN]);
  await w.fails("NotOwner", EVE, w.earn, EARN.abi, "acceptOwner", []);
  assert.equal((await w.read(w.earn, EARN.abi, "owner")).toLowerCase(), OWNER.toLowerCase());
  await w.must(BEN, w.earn, EARN.abi, "acceptOwner", []);
  assert.equal((await w.read(w.earn, EARN.abi, "owner")).toLowerCase(), BEN.toLowerCase());
});
