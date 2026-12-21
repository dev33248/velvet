import type { Metadata } from "next";
import { Shell } from "@/components/Site";
import { Gate } from "@/components/Gate";
import { Secrets } from "@/components/Secrets";

export const metadata: Metadata = {
  title: "Secrets | Velvet",
  description: "API keys and tokens you store once and load into any machine.",
};

export default function Page() {
  return (
    <Shell>
      <section className="market solo">
        <div className="head">
          <div>
            <h2>Secrets</h2>
            <p>API keys and tokens you store once and load into any machine you rent.</p>
          </div>
        </div>
        <Gate>
          <Secrets />
        </Gate>
      </section>
    </Shell>
  );
}
