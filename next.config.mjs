import { fileURLToPath } from "node:url";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  webpack(config) {
    // Privy's optional Farcaster/Solana adapter isn't used by this EVM checkout.
    config.resolve.fallback = { ...config.resolve.fallback, "@farcaster/mini-app-solana": false };
    config.module.rules.push({
      test: /@spicenet-io[\\/]spiceflow-core[\\/]dist[\\/]index\.c?js$/,
      loader: fileURLToPath(new URL("./scripts/public-spice-rpc.cjs", import.meta.url)),
    });
    return config;
  },
};
export default nextConfig;
