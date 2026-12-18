import type { Metadata } from "next";
import { Shell } from "@/components/Site";
import { Earn } from "@/components/Earn";

export const metadata: Metadata = {
  title: "vEarn | Velvet",
  description: "Put USDG to work in a lending vault on Robinhood Chain, with live rates read from the chain.",
};

export default function Page() {
  return (
    <Shell>
      <section className="market solo">
        <div className="head">
          <div>
            <h2>vEarn</h2>
            <p>Your USDG earns interest in a lending vault and stays yours. It's the first half of vRAM: next, that interest becomes GPU time.</p>
          </div>
        </div>
        <Earn />
      </section>
    </Shell>
  );
}
