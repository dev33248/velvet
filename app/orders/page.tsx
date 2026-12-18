import type { Metadata } from "next";
import { Shell } from "@/components/Site";
import { Gate } from "@/components/Gate";
import { Orders } from "@/components/Orders";

export const metadata: Metadata = {
  title: "Orders | Velvet",
  description: "Limit orders for GPUs: rent automatically when a card reaches your price.",
};

export default function Page() {
  return (
    <Shell>
      <section className="market solo">
        <div className="head">
          <div>
            <h2>Orders</h2>
            <p>Name your price for a GPU and Velvet rents it the moment the market gets there.</p>
          </div>
        </div>
        <Gate>
          <Orders />
        </Gate>
      </section>
    </Shell>
  );
}
