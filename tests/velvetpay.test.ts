import assert from "node:assert/strict";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { pad, toEventSelector, toFunctionSelector, toHex } from "viem";
import { POST } from "../app/api/topup/route";

test("only a confirmed VelvetPay payment credits the Paid payer, once per log", async (t) => {
  const payer = pad("0x01", { size: 20 });
  const sender = pad("0x02", { size: 20 });
  const pay = pad("0x03", { size: 20 });
  const usdg = pad("0x04", { size: 20 });
  const payment = pad("0x11");
  const failed = pad("0x12");
  const unrelated = pad("0x13");
  process.env.NEXT_PUBLIC_VELVETPAY_ADDRESS = pay;
  process.env.NEXT_PUBLIC_USDG_ADDRESS = usdg;
  process.env.NEXT_PUBLIC_RPC_URL = "https://rpc.velvet.test";
  process.env.DATABASE_URL = "postgresql://test@db.velvet.test/velvet";

  const db = new PGlite();
  t.after(() => db.close());
  t.mock.method(globalThis, "fetch", async (_url: unknown, init: RequestInit) => {
    const { query, params, id, method } = JSON.parse(String(init.body));
    // Run Neon's SQL, including migrations, against in-memory Postgres.
    if (query) {
      const { fields, rows } = await db.query<unknown[]>(query, params, { rowMode: "array" });
      return Response.json({ fields, rows: rows.map((row) => row.map(String)) });
    }
    const reply = (result: unknown) => Response.json({ jsonrpc: "2.0", id, result });
    if (method === "eth_call") {
      const { to, data } = params[0];
      if (to === usdg && data === toFunctionSelector("decimals()")) return reply(pad("0x06"));
      if (to === pay && data === toFunctionSelector("treasury()")) return reply(pad("0x05"));
      assert.fail("Unexpected contract read");
    }
    assert.equal(method, "eth_getTransactionReceipt");
    const [txHash] = params;
    const log = {
      address: txHash === unrelated ? usdg : pay,
      topics: [toEventSelector("Paid(bytes32,address,uint256)"), pad("0x42"), pad(payer)],
      data: pad(toHex(10_000_000n)),
      logIndex: "0x2",
    };
    return reply({ transactionHash: txHash, from: sender, status: txHash === failed ? "0x0" : "0x1", logs: [log] });
  });

  const topup = (txHash: string) => POST(new Request("https://velvet.test/api/topup", { method: "POST", body: JSON.stringify({ txHash }) }));
  assert.equal((await topup(failed)).status, 400);
  assert.equal((await topup(unrelated)).status, 400);
  assert.deepEqual(await (await topup(payment)).json(), { addedUsd: 10, balanceUsd: 10 });
  assert.deepEqual(await (await topup(payment)).json(), { addedUsd: 0, balanceUsd: 10 });
  assert.deepEqual((await db.query("SELECT wallet, balance_micro::int FROM accounts")).rows, [{ wallet: payer, balance_micro: 10_000_000 }]);
  assert.deepEqual((await db.query("SELECT ref FROM ledger")).rows, [{ ref: `${payment}:2` }]);
});
