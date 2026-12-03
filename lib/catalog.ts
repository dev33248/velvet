// The five ready setups a customer can launch. The image names are filled in
// when the Akash deploy step is wired up.
export type SetupId = "chat-model" | "image-gen" | "jupyter" | "ubuntu-ssh" | "desktop";

export interface Setup {
  id: SetupId;
  name: string;
  blurb: string;
}

export const SETUPS: Record<SetupId, Setup> = {
  "chat-model": { id: "chat-model", name: "Chat model server", blurb: "An open model behind an API you can call." },
  "image-gen": { id: "image-gen", name: "Image generator", blurb: "A web page for making images." },
  jupyter: { id: "jupyter", name: "Jupyter notebook", blurb: "A notebook in your browser with the GPU attached." },
  "ubuntu-ssh": { id: "ubuntu-ssh", name: "Ubuntu with SSH", blurb: "A plain Linux machine you log in to." },
  desktop: { id: "desktop", name: "Browser desktop", blurb: "A full desktop you open in a browser tab." },
};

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
  v100: "V100",
  a100: "A100",
  pro6000se: "RTX PRO 6000",
  pro6000we: "RTX PRO 6000",
  h100: "H100",
};
