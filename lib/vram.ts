// vRAM is Velvet's compute credit. 1 vRAM buys $1 of GPU time.
// Yield kept as vRAM is worth 1.2x. Yield withdrawn as cash is worth 1x.
export const VRAM_BONUS = 1.2;

export function monthlyYieldUsd(depositUsd: number, ratePercent: number): number {
  return (Math.max(0, depositUsd) * Math.max(0, ratePercent)) / 100 / 12;
}

export function monthlyVram(depositUsd: number, ratePercent: number, bonus = VRAM_BONUS): number {
  return monthlyYieldUsd(depositUsd, ratePercent) * bonus;
}

export function gpuHours(vram: number, usdPerHour: number): number {
  return usdPerHour > 0 ? Math.floor(vram / usdPerHour) : 0;
}
