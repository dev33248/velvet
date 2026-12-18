import type { Metadata } from "next";
import { Shell } from "@/components/Site";
import { YieldCalc } from "@/components/Landing";
import { Notify } from "@/components/Notify";

export const metadata: Metadata = {
  title: "vRAM | Velvet",
  description: "vRAM turns the interest on your USDG into GPU time. It isn't live yet.",
};

export default function Page() {
  return (
    <Shell>
      <section className="market solo">
        <div className="head">
          <div>
            <h2>vRAM</h2>
            <p>vRAM isn't live yet. It will turn the interest on your USDG into GPU time, so you keep your dollars and what they earn runs the machine.</p>
          </div>
        </div>
        <div className="vram-calc">
          <YieldCalc />
        </div>
        <ol className="vram-steps">
          <li>
            <b>Deposit</b>
            <span>Put in USDG. It goes into a lending vault and stays yours. Take it out whenever you want.</span>
          </li>
          <li>
            <b>Earn</b>
            <span>Your deposit earns interest. Keep that interest as vRAM and every $1 becomes 1.2 vRAM, or withdraw it as cash at 1 to 1.</span>
          </li>
          <li>
            <b>Compute</b>
            <span>Spend vRAM on any GPU in the marketplace. 1 vRAM is $1 of GPU time.</span>
          </li>
        </ol>
        <h3 className="sub">Want in when it opens?</h3>
        <Notify />
      </section>
    </Shell>
  );
}
