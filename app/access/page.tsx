import type { Metadata } from "next";
import { Shell } from "@/components/Site";
import { Gate } from "@/components/Gate";
import { EarlyAccess } from "@/components/EarlyAccess";

export const metadata: Metadata = {
  title: "Early access | Velvet",
  description: "Early access requests.",
};

export default function Page() {
  return (
    <Shell>
      <section className="market solo">
        <div className="head">
          <div>
            <h2>Early access</h2>
            <p>Requests to use abliterated models.</p>
          </div>
        </div>
        <Gate>
          <EarlyAccess />
        </Gate>
      </section>
    </Shell>
  );
}
