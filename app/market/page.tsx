import type { Metadata } from "next";
import { Market } from "@/components/Market";
import { Shell } from "@/components/Site";

export const metadata: Metadata = {
  title: "Marketplace | Velvet",
  description: "Every GPU that's free right now, with live prices. Pay with USDG, NVDA or AMD on Robinhood Chain.",
};

export default function MarketPage() {
  return (
    <Shell>
      <Market />
    </Shell>
  );
}
