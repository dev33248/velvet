import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Velvet",
  description: "Yield in. Compute out. Rent a GPU by chatting, pay in USDG on Robinhood Chain.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
