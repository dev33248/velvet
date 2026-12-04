// The five ready setups a customer can launch. The image names are filled in
// when the Akash deploy step is wired up.
export type SetupId = "chat-model" | "image-gen" | "jupyter" | "ubuntu-ssh" | "desktop";

export interface Setup {
  id: SetupId;
  name: string;
  blurb: string;
  ready: boolean; // false until this setup can be launched
}

export const SETUPS: Record<SetupId, Setup> = {
  "chat-model": { id: "chat-model", name: "Chat model server", blurb: "A chat page and API for open models you pick.", ready: true },
  "image-gen": { id: "image-gen", name: "Image generator", blurb: "A web page for making images.", ready: false },
  jupyter: { id: "jupyter", name: "Jupyter notebook", blurb: "A notebook in your browser with the GPU attached.", ready: true },
  "ubuntu-ssh": { id: "ubuntu-ssh", name: "Ubuntu with SSH", blurb: "A plain Linux machine you log in to.", ready: false },
  desktop: { id: "desktop", name: "Browser desktop", blurb: "A full desktop you open in a browser tab.", ready: true },
};

// One plain line on what a card of this size is good for.
export function goodFor(memoryGb: number): string {
  if (memoryGb >= 80) return "Runs 70B chat models and fine-tuning";
  if (memoryGb >= 48) return "Big image and video models";
  if (memoryGb >= 32) return "Chat models up to about 35B, fast images";
  if (memoryGb >= 24) return "Flux and SDXL images, mid-size chat models";
  return "Notebooks and small models";
}

// GPU families we are willing to recommend, best known names for display.
// Anything not listed here is ignored even if Akash has it (very old cards).
export const GPU_NAMES: Record<string, string> = {
  t4: "T4",
  rtx3090: "RTX 3090",
  rtx3090ti: "RTX 3090 Ti",
  rtx4000ada: "RTX 4000 Ada",
  rtx4080: "RTX 4080",
  rtx4090: "RTX 4090",
  rtx5090: "RTX 5090",
  a100: "A100",
  pro6000se: "RTX PRO 6000",
  pro6000we: "RTX PRO 6000",
  h100: "H100",
};
