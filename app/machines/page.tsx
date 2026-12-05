import type { Metadata } from "next";
import { Shell } from "@/components/Site";
import { Machines } from "@/components/Machines";

export const metadata: Metadata = {
  title: "My machines | Velvet",
  description: "The GPUs you're renting on Velvet.",
};

export default function MachinesPage() {
  return (
    <Shell>
      <Machines />
    </Shell>
  );
}
