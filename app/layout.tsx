import type { Metadata } from "next";
import "./globals.css";
import "./landing.css";
import "./inner.css";

export const metadata: Metadata = {
  title: "Velvet",
  description: "GPUs by the second, paid with the stocks that make them or funded by your yield, picked for you if you ask.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
