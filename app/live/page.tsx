import type { Metadata } from "next";
import { Shell } from "@/components/Site";
import { Board } from "@/components/Board";

export const metadata: Metadata = {
  title: "Live | Velvet",
  description: "Velvet in numbers: machines running now, GPU time sold and rentals so far.",
};

export default function Page() {
  return (
    <Shell>
      <Board />
    </Shell>
  );
}
