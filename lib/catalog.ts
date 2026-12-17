// The setups a customer can launch. The image names are filled in
// when the Akash deploy step is wired up.
export type SetupId = "image-gen" | "jupyter" | "ubuntu-ssh" | "desktop" | "chat" | "custom" | "model";

export interface Setup {
  id: SetupId;
  name: string;
  blurb: string;
  ready: boolean; // false until this setup can be launched
}

export const SETUPS: Record<SetupId, Setup> = {
  "image-gen": { id: "image-gen", name: "ComfyUI", blurb: "ComfyUI in your browser, for making images.", ready: true },
  jupyter: { id: "jupyter", name: "Jupyter notebook", blurb: "A notebook in your browser with the GPU attached.", ready: true },
  "ubuntu-ssh": { id: "ubuntu-ssh", name: "Ubuntu with SSH", blurb: "A plain Linux machine you log in to with your own SSH key.", ready: true },
  desktop: { id: "desktop", name: "Browser desktop", blurb: "A full desktop you open in a browser tab.", ready: true },
  chat: { id: "chat", name: "Open WebUI chat", blurb: "A chat page with Ollama behind it. Pull any open model and talk to it.", ready: true },
  custom: { id: "custom", name: "Your own Docker image", blurb: "Any public image, with one web port opened.", ready: true },
  model: { id: "model", name: "Hugging Face model", blurb: "Paste any public model from Hugging Face. Get a chat page or an API.", ready: true },
};

// Setups a limit order can start: the ones that need nothing typed in.
export const ORDER_SETUPS: SetupId[] = ["jupyter", "desktop", "chat", "image-gen"];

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

// What a customer may send with an order for the setups that need more than a name.
export const IMAGE_RE = /^[a-z0-9][a-z0-9._/:@-]{0,198}[a-zA-Z0-9]$/;
export const SSH_KEY_RE = /^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(256|384|521)|sk-ssh-ed25519@openssh\.com|sk-ecdsa-sha2-nistp256@openssh\.com) [A-Za-z0-9+/]{40,1200}={0,3}( [\w.@+-]{1,80})?$/;

// Roughly how long each setup takes from order to ready, mostly the download.
// Shown when choosing a setup and while a machine starts.
export const SETUP_ETA: Record<SetupId, { text: string; minutes: number }> = {
  desktop: { text: "about 1 minute", minutes: 1.5 },
  "ubuntu-ssh": { text: "about 1 minute", minutes: 1.5 },
  "image-gen": { text: "2 to 3 minutes", minutes: 3 },
  chat: { text: "3 to 4 minutes", minutes: 4 },
  jupyter: { text: "3 to 5 minutes", minutes: 5 },
  custom: { text: "depends on your image", minutes: 4 },
  model: { text: "depends on the model's size", minutes: 6 },
};
