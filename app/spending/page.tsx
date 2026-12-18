import type { Metadata } from "next";
import { Shell } from "@/components/Site";
import { Machines } from "@/components/Machines";

export const metadata: Metadata = {
  title: "Spending | Velvet",
  description: "What you've spent on Velvet and every rental you've finished.",
};

export default function Page() {
  return (
    <Shell>
      <Machines view="spending" />
    </Shell>
  );
}
