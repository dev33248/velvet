import type { Metadata } from "next";
import { Shell } from "@/components/Site";
import { StatusBoard } from "@/components/Board";

export const metadata: Metadata = {
  title: "Status | Velvet",
  description: "Whether the GPU market, accounts and per-second billing are working right now.",
};

export default function Page() {
  return (
    <Shell>
      <StatusBoard />
    </Shell>
  );
}
