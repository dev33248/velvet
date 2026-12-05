import type { Metadata } from "next";
import { Market } from "@/components/Market";
import { Shell } from "@/components/Site";

export const metadata: Metadata = {
  title: "Marketplace | Velvet",
  description: "Every GPU that's free right now, with live prices. Pay in USDG on Robinhood Chain, billed by the second.",
};

export default function MarketPage() {
  return (
    <Shell>
      <Market />
    </Shell>
  );
}
