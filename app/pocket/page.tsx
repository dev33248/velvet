import type { Metadata } from "next";
import { Shell } from "@/components/Site";
import { Gate } from "@/components/Gate";
import { Allowances } from "@/components/Allowances";

export const metadata: Metadata = {
  title: "Pocket | Velvet",
  description: "Keys that let an AI agent rent GPUs from your credit, inside a budget you set.",
};

export default function Page() {
  return (
    <Shell>
      <section className="market solo">
        <div className="head">
          <div>
            <h2>Pocket</h2>
            <p>Give an AI agent or a teammate their own budget to rent GPUs from. They can only spend what you put in.</p>
          </div>
        </div>
        <Gate>
          <Allowances />
        </Gate>
      </section>
    </Shell>
  );
}
