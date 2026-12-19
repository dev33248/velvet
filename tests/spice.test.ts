import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeFunctionData, erc20Abi, pad, toEventSelector, toHex, type Log } from "viem";
import { claimCredit, paymentCalls, usdg, velvetPay } from "../lib/velvetPay";

const payer = pad("0xaa", { size: 20 });
const pay = pad("0xbb", { size: 20 });
const other = pad("0xcc", { size: 20 });
const order = { payer, pay, dollars: "10.01" };
const amount = 10_010_000n;
const id = pad("0x01");
const ctx = {
  chainId: usdg.chainId, destinationToken: usdg.address,
  executorAddress: payer, beneficiary: payer, userAddress: payer,
};

test("the Velvet wallet approves exactly the requested USDG and pays the same amount", () => {
  const [approval, payment] = paymentCalls(order, id, amount, ctx);
  assert.equal(approval.to, usdg.address);
  assert.deepEqual(decodeFunctionData({ abi: erc20Abi, data: approval.data }), { functionName: "approve", args: [pay, amount] });
  assert.equal(payment.to, pay);
  assert.deepEqual(decodeFunctionData({ abi: velvetPay, data: payment.data }), { functionName: "pay", args: [id, amount] });
  assert.equal(approval.value + payment.value, 0n);
  for (const mismatch of [{ chainId: 8453 }, { destinationToken: other }, { executorAddress: other }, { beneficiary: other }])
    assert.throws(() => paymentCalls(order, id, amount, { ...ctx, ...mismatch }));
  assert.throws(() => paymentCalls(order, id, amount + 1n, ctx));
  assert.throws(() => paymentCalls(order, id, amount - 1n, ctx));
});

test("credit needs a matching payment and retries only its receipt after a lost response", async t => {
  const transactionHash = pad("0x02");
  const log: Log = {
    address: pay, topics: [toEventSelector("Paid(bytes32,address,uint256)"), id, pad(payer)], data: pad(toHex(amount)),
    blockHash: pad("0x03"), blockNumber: 1n, transactionHash, transactionIndex: 0, logIndex: 0, removed: false,
  };
  const receipt = { transactionHash, status: "success", logs: [log] };
  const requests: unknown[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "/api/topup");
    assert.equal(init.method, "POST");
    requests.push(JSON.parse(String(init.body)));
    if (requests.length === 1) throw new Error("Lost response");
    if (requests.length === 2) return Response.json({ held: true }, { status: 202 });
    if (requests.length === 3) return Response.json({ addedUsd: 10.01, balanceUsd: 11.01 });
    return Response.json({ addedUsd: 0, balanceUsd: 11.01 });
  });
  await assert.rejects(claimCredit(order, { ...receipt, status: "reverted" }));
  await assert.rejects(claimCredit(order, { ...receipt, logs: [] }));
  await assert.rejects(claimCredit({ ...order, pay: other }, receipt));
  await assert.rejects(claimCredit({ ...order, payer: other }, receipt));
  await assert.rejects(claimCredit({ ...order, dollars: "10" }, receipt));
  assert.equal(requests.length, 0);
  await assert.rejects(claimCredit(order, receipt), /Lost response/);
  await assert.rejects(claimCredit(order, receipt), /confirmed/);
  assert.deepEqual(await claimCredit(order, receipt), { addedUsd: 10.01, balanceUsd: 11.01 });
  assert.deepEqual(await claimCredit(order, receipt), { addedUsd: 0, balanceUsd: 11.01 });
  assert.deepEqual(requests, Array(4).fill({ txHash: transactionHash }));
});
