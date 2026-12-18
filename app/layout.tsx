import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./landing.css";
import "./inner.css";

const description = "Compute as a liquid market, for people and AI agents. Rent NVIDIA GPUs from your wallet on Robinhood Chain, billed by the second in USDG.";

export const metadata: Metadata = {
  other: { "hey-research-verification": "X37YJgLhD7Qr6xi40pM_-HeiltCqGcve" },
  metadataBase: new URL("https://www.velvet.computer"),
  title: "Velvet",
  description,
  applicationName: "Velvet",
  appleWebApp: { capable: true, title: "Velvet", statusBarStyle: "black-translucent" },
  openGraph: { title: "Velvet", description, url: "/", siteName: "Velvet", type: "website" },
  twitter: { card: "summary_large_image", title: "Velvet", description },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#030306", viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
