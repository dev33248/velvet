import type { Metadata } from "next";
import { Shell } from "@/components/Site";

export const metadata: Metadata = {
  title: "vRAM | Velvet",
  description: "vRAM turns the interest on your USDG into GPU time. Soon.",
};

// The page is one screen on standby: the name, seen through the test card, and one word.
export default function Page() {
  return (
    <Shell>
      <section className="vsoon">
        <div className="vsoon-room" aria-hidden="true">
          <i className="vsoon-beam" />
          <i className="vsoon-floor" />
        </div>
        <div className="vsoon-mid">
          <h1 className="vsoon-word" data-t="vRAM">
            vRAM
          </h1>
          <span className="vsoon-echo" aria-hidden="true">
            vRAM
          </span>
          <p className="vsoon-soon">Soon</p>
        </div>
        <i className="vsoon-grain" aria-hidden="true" />
        <i className="vsoon-lines" aria-hidden="true" />
        <i className="vsoon-on" aria-hidden="true" />
      </section>
    </Shell>
  );
}
