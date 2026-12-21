import type { Metadata } from "next";
import { Shell } from "@/components/Site";
import { Gate } from "@/components/Gate";
import { Schedules } from "@/components/Schedules";

export const metadata: Metadata = {
  title: "Schedules | Velvet",
  description: "Scheduled rentals: a GPU that starts on the days and time you pick, and stops when the run is over.",
};

export default function Page() {
  return (
    <Shell>
      <section className="market solo">
        <div className="head">
          <div>
            <h2>Schedules</h2>
            <p>GPUs that start themselves on the days and time you pick, and stop when the run is over.</p>
          </div>
        </div>
        <Gate>
          <Schedules />
        </Gate>
      </section>
    </Shell>
  );
}
