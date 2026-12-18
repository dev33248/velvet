import type { MetadataRoute } from "next";

// What a phone or desktop needs to install Velvet as its own app.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Velvet",
    short_name: "Velvet",
    description: "Rent NVIDIA GPUs from your wallet on Robinhood Chain, billed by the second.",
    id: "/",
    start_url: "/market?from=app",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#030306",
    theme_color: "#030306",
    categories: ["developer", "productivity", "finance"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Rent a GPU", url: "/market?from=app", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "My machines", url: "/machines?from=app", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Spending", url: "/spending?from=app", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
