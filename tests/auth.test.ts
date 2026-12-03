import assert from "node:assert/strict";
import { test } from "node:test";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

process.env.SESSION_SECRET = "test-secret-test-secret-test-secret-1234";
process.env.CRON_SECRET = "operator-secret-123456";

const cookieOf = (res: Response) => (res.headers.get("set-cookie") ?? "").split(";")[0];
const withCookie = (cookie: string) => new Request("https://velvet.test/api/account", { headers: { cookie } });

test("a wallet signs in by signing our message, and the session is recognised", async () => {
  const { challenge, signIn, sessionWallet } = await import("../lib/server");
  const me = privateKeyToAccount(generatePrivateKey());
  const c = challenge(me.address)!;
  const signature = await me.signMessage({ message: c.message });
  const res = await signIn({ address: me.address, ...c, signature });
  assert.ok(res, "sign-in succeeds");
  assert.equal(sessionWallet(withCookie(cookieOf(res!))), me.address.toLowerCase());
});

test("sign-in refuses a wrong signer, a changed message and a forged cookie", async () => {
  const { challenge, signIn, sessionWallet } = await import("../lib/server");
  const me = privateKeyToAccount(generatePrivateKey());
  const thief = privateKeyToAccount(generatePrivateKey());
  const c = challenge(me.address)!;

  assert.equal(await signIn({ address: me.address, ...c, signature: await thief.signMessage({ message: c.message }) }), null);

  const edited = c.message.replace(me.address.toLowerCase(), thief.address.toLowerCase());
  assert.equal(await signIn({ address: thief.address, message: edited, proof: c.proof, signature: await thief.signMessage({ message: edited }) }), null);

  const far = Math.floor(Date.now() / 1000) + 9999;
  assert.equal(sessionWallet(withCookie(`velvet_session=${me.address.toLowerCase()}.${far}.${"0".repeat(64)}`)), null);
  assert.equal(sessionWallet(withCookie("")), null);
  assert.equal(challenge("not-an-address"), null);
});

test("only the operator secret opens the operator routes", async () => {
  const { isOperator } = await import("../lib/server");
  const ask = (auth?: string) => new Request("https://velvet.test/api/ops", { headers: auth ? { authorization: auth } : {} });
  assert.equal(isOperator(ask("Bearer operator-secret-123456")), true);
  assert.equal(isOperator(ask("Bearer wrong")), false);
  assert.equal(isOperator(ask()), false);
});
