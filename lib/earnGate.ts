import { createHmac, timingSafeEqual } from "node:crypto";

// vEarn is closed to the public while it is being built. The page and its numbers
// are only served to a browser that has given the password. With no password set
// in the environment, nobody gets in.
export const EARN_COOKIE = "velvet_earn";
const secret = () => process.env.SESSION_SECRET || "";
const pass = () => process.env.EARN_PASSWORD || "";

export const earnTicket = () => (pass() && secret() ? createHmac("sha256", secret()).update(`earn:${pass()}`).digest("hex") : "");

const same = (a: string, b: string) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};
export const rightPassword = (given: string) => !!pass() && !!secret() && same(createHmac("sha256", secret()).update(given).digest("hex"), createHmac("sha256", secret()).update(pass()).digest("hex"));
export const earnUnlocked = (cookie: string | undefined) => !!cookie && !!earnTicket() && same(cookie, earnTicket());
