import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Shell } from "@/components/Site";
import { Earn } from "@/components/Earn";
import { EarnLock } from "@/components/EarnLock";
import { EARN_COOKIE, earnUnlocked } from "@/lib/earnGate";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "vEarn | Velvet", description: "vEarn is being built.", robots: { index: false, follow: false } };

// Closed to the public for now: without the password, none of vEarn is sent to the browser.
export default function Page() {
  const open = earnUnlocked(cookies().get(EARN_COOKIE)?.value);
  return (
    <Shell>
      <section className="market solo">
        <div className="head">
          <div>
            <h2>vEarn</h2>
            {open && <p>Your USDG earns interest in a lending vault and stays yours. It's the first half of vRAM: next, that interest becomes GPU time.</p>}
          </div>
        </div>
        {open ? <Earn /> : <EarnLock />}
      </section>
    </Shell>
  );
}
