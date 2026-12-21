// Core embeds provider URLs as failover endpoints even with rpcOverrides.
// Only ship public endpoints, including in development bundles and source maps.
const { getChainMeta } = require("@spicenet-io/spiceflow-core");
const rpc = require("../lib/spiceRpc.json");

module.exports = function publicRpc(source) {
  for (const [id, url] of Object.entries(rpc)) {
    const fallback = getChainMeta(Number(id))?.rpcUrl;
    if (fallback) source = source.replaceAll(fallback, url);
  }
  if (/\.alchemy\.com\/v2\/[\w-]{10}/.test(source)) throw new Error("Unexpected RPC credential in Spice Flow");
  return source;
};
