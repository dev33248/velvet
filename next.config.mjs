/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // The Akash SDK is loaded as-is on the server instead of being bundled.
  experimental: { serverComponentsExternalPackages: ["@akashnetwork/chain-sdk", "@cosmjs/amino"] },
};
export default nextConfig;
