// First line of defence against jobs we won't run. The payment and deploy
// steps add per-wallet caps on top of this.
const BLOCKED: [RegExp, string][] = [
  [/\b(crypto ?mining|mining rig|mine (crypto|bitcoin|btc|monero|eth\w*|coins?|tokens?)|(crypto|bitcoin|gpu) miner|xmrig|monero|hashrate)\b/i, "Velvet doesn't rent GPUs for crypto mining."],
  [/\b(ddos|botnet|hashcat|crack(ing)? passwords?|brute ?force)\b/i, "Velvet can't be used for attacks or password cracking."],
  [/\b(deepfake|undress|nudify)\b/i, "Velvet can't be used to make fake or intimate images of real people."],
];

export function blockedReason(text: string): string | null {
  for (const [re, reason] of BLOCKED) if (re.test(text)) return reason;
  return null;
}
