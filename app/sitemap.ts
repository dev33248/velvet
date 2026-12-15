import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/market", "/machines", "/agents", "/docs", "/live", "/status", "/vvet", "/changelog"].map((p) => ({ url: `https://www.velvet.computer${p}` }));
}
