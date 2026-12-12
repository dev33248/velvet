// Rough time and cost for a job on each GPU. The speeds are ballpark
// figures from public benchmarks, not measured on Velvet, so every number
// shown from here is labelled as a rough estimate.
export interface Task {
  id: string;
  label: string;
  unit: string; // what one "amount" is, in words
  sizes: number[];
  gb: number; // smallest GPU memory that runs it
  secs: Record<string, number>; // seconds of GPU time for one unit, by card
}

export const TASKS: Task[] = [
  {
    id: "sdxl",
    label: "SDXL images",
    unit: "images",
    sizes: [100, 500, 2000, 10000],
    gb: 12,
    secs: { t4: 28, rtx4000ada: 9, rtx3090: 6, rtx3090ti: 5.5, rtx4080: 5, a100: 4.5, rtx4090: 3.5, h100: 2.8, pro6000se: 2.6, pro6000we: 2.6, rtx5090: 2.5 },
  },
  {
    id: "flux",
    label: "Flux images",
    unit: "images",
    sizes: [100, 500, 2000, 10000],
    gb: 24,
    secs: { rtx3090: 26, rtx3090ti: 24, a100: 16, rtx4090: 15, pro6000se: 9.5, pro6000we: 9.5, rtx5090: 9, h100: 9 },
  },
  {
    id: "whisper",
    label: "Audio to text",
    unit: "hours of audio",
    sizes: [1, 10, 50, 200],
    gb: 10,
    secs: { t4: 180, rtx4000ada: 90, rtx3090: 60, rtx3090ti: 55, rtx4080: 55, a100: 45, rtx4090: 40, h100: 30, pro6000se: 30, pro6000we: 30, rtx5090: 30 },
  },
];

// Null when we have no speed for that card or it is too small for the task.
export function estimate(task: Task, amount: number, model: string, memoryGb: number, usdPerHour: number) {
  const each = task.secs[model];
  if (!each || memoryGb < task.gb) return null;
  const seconds = each * amount;
  return { seconds, usd: (seconds / 3600) * usdPerHour };
}

export function took(seconds: number): string {
  if (seconds < 90) return `${Math.max(1, Math.round(seconds))} sec`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  if (seconds < 86400) {
    const h = Math.floor(seconds / 3600);
    const m = Math.round((seconds - h * 3600) / 60);
    return m ? `${h} hr ${m} min` : `${h} hr`;
  }
  return `${Math.round((seconds / 86400) * 10) / 10} days`;
}

export function cost(usd: number): string {
  return usd < 0.01 ? "under $0.01" : `$${usd.toFixed(2)}`;
}
