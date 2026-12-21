import type { Metadata } from "next";
import { Shell } from "@/components/Site";
import { Gate } from "@/components/Gate";
import { Workspaces } from "@/components/Workspaces";

export const metadata: Metadata = {
  title: "Workspaces | Velvet",
  description: "Your files, models and settings, kept between machines and providers.",
};

export default function Page() {
  return (
    <Shell>
      <section className="market solo">
        <div className="head">
          <div>
            <h2>Workspaces</h2>
            <p>Your files, models and settings, kept between machines. Pick one when you rent and it is copied in, then saved again when the machine stops.</p>
          </div>
        </div>
        <Gate>
          <Workspaces />
        </Gate>
      </section>
    </Shell>
  );
}
