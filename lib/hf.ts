// Hugging Face models. A customer pastes a model link and Velvet runs it:
// as a chat page (Open WebUI with Ollama, from a GGUF file) or as an
// OpenAI-style API (vLLM, from the original weights). Before anything is
// rented we read the model's files from Hugging Face and check it fits the
// card, so a launch that would only crash never starts.
export type ModelMode = "chat" | "api";

export interface ModelPlan {
  repo: string; // owner/name
  mode: ModelMode;
  tag: string | null; // the GGUF quant Ollama pulls, like Q4_K_M
  file: string | null; // the GGUF file chosen, for chat
  downloadGb: number; // what the machine has to download
  needGb: number; // GPU memory it needs, roughly
}

export const MAX_DOWNLOAD_GB = { chat: 40, api: 60 }; // keeps start-up to minutes, not hours

// "https://huggingface.co/owner/name/tree/main" or "owner/name" to "owner/name".
export function repoOf(input: string): string | null {
  const s = input.trim().replace(/^(https?:\/\/)?(www\.)?(huggingface\.co|hf\.co)\//, "").split(/[?#]/)[0];
  const [owner, name] = s.split("/");
  if (!owner || !name || !/^[\w.-]{1,96}$/.test(owner) || !/^[\w.-]{1,96}$/.test(name)) return null;
  return `${owner}/${name}`;
}

// The quant label in a GGUF file name, like Q4_K_M or UD-Q4_K_XL.
export function quantOf(file: string): string | null {
  const m = /((?:UD-)?(?:DW-)?(?:I?Q\d(?:_[A-Z0-9]+)*|BF16|F16))\.gguf$/i.exec(file.split("/").pop() ?? "");
  return m ? m[1] : null;
}

interface HfModel {
  id?: string;
  gated?: boolean | string;
  private?: boolean;
  disabled?: boolean;
  safetensors?: { total?: number };
  siblings?: { rfilename: string; size?: number }[];
  tags?: string[];
}

export class ModelError extends Error {}

export async function readModel(repo: string): Promise<HfModel> {
  const r = await fetch(`https://huggingface.co/api/models/${repo}?blobs=true`, { cache: "no-store", signal: AbortSignal.timeout(12000) }).catch(() => null);
  if (!r) throw new ModelError("Hugging Face didn't answer. Try again in a moment.");
  if (r.status === 401 || r.status === 404) throw new ModelError("We couldn't find that model on Hugging Face. Check the link. Private models aren't supported.");
  if (!r.ok) throw new ModelError("Hugging Face didn't answer. Try again in a moment.");
  return (await r.json()) as HfModel;
}

// Picks what to download and checks it fits. memoryGb is the card's memory, count how many cards.
export function planModel(repo: string, m: HfModel, mode: ModelMode, memoryGb: number, count: number): ModelPlan {
  if (m.gated) throw new ModelError("That model is gated: Hugging Face makes you accept its licence first. Velvet runs public models only for now.");
  if (m.private || m.disabled) throw new ModelError("That model isn't public.");
  const have = memoryGb * count;
  const gb = (bytes: number) => Math.round((bytes / 1e9) * 10) / 10;
  if (mode === "chat") {
    // One whole GGUF file. Split files ("-00001-of-00003") aren't pulled by Ollama.
    const files = (m.siblings ?? []).filter((s) => s.rfilename.toLowerCase().endsWith(".gguf") && !/-\d{5}-of-\d{5}\.gguf$/i.test(s.rfilename) && !/mmproj|dflash/i.test(s.rfilename) && s.size);
    if (!files.length) throw new ModelError("That model has no single-file GGUF version, which the chat page needs. Look for a repo ending in -GGUF, or pick the API option.");
    // Prefer Q4_K_M, the usual sweet spot, then the biggest file that fits.
    const fits = (s: { size?: number }) => gb(s.size!) * 1.15 + 1.5 <= have;
    const q4 = files.filter((s) => /q4_k_m/i.test(s.rfilename) && fits(s)).sort((a, b) => a.size! - b.size!)[0];
    const pick = q4 ?? files.filter(fits).sort((a, b) => b.size! - a.size!)[0];
    if (!pick) {
      const small = files.sort((a, b) => a.size! - b.size!)[0];
      throw new ModelError(`Even its smallest file (${gb(small.size!)} GB) needs more than this card's ${have} GB of GPU memory. Pick a bigger card.`);
    }
    const downloadGb = gb(pick.size!);
    if (downloadGb > MAX_DOWNLOAD_GB.chat) throw new ModelError(`That file is ${downloadGb} GB. We start models up to ${MAX_DOWNLOAD_GB.chat} GB for now, so a launch doesn't spend an hour downloading.`);
    return { repo, mode, file: pick.rfilename, tag: quantOf(pick.rfilename), downloadGb, needGb: Math.ceil(downloadGb * 1.15 + 1.5) };
  }
  // API: vLLM loads the original weights, about 2 bytes a parameter, plus room to work.
  if (count !== 1) throw new ModelError("The API option runs on one card for now.");
  const params = m.safetensors?.total;
  if (!params) throw new ModelError("That model has no safetensors weights, which the API option needs. Try the chat option with a GGUF version.");
  const weights = gb(params * 2);
  const need = Math.ceil(weights * 1.2 + 2);
  if (need > have) throw new ModelError(`That model needs about ${need} GB of GPU memory as an API. This card has ${have} GB. Pick a bigger card, or the chat option, which uses a smaller file.`);
  if (weights > MAX_DOWNLOAD_GB.api) throw new ModelError(`That model is about ${weights} GB. We start API models up to ${MAX_DOWNLOAD_GB.api} GB for now.`);
  return { repo, mode, file: null, tag: null, downloadGb: weights, needGb: need };
}

// Models with a one-tap button. All public, each one GGUF file that fits a 24 GB card
// or smaller. Checked on Hugging Face on 16 Dec 2026.
export interface Featured {
  repo: string;
  name: string;
  blurb: string;
  minGb: number;
  uncensored?: boolean; // abliterated: early access only
}
export const FEATURED: Featured[] = [
  { repo: "unsloth/Qwen3.8-27B-GGUF", name: "Qwen3.8 27B", blurb: "A strong all-round chat model.", minGb: 24 },
  { repo: "huihui-ai/Huihui-Qwen3.8-27B-abliterated-GGUF", name: "Qwen3.8 27B Abliterated", blurb: "Qwen3.8 27B with its refusals removed.", minGb: 24, uncensored: true },
  { repo: "unsloth/gemma-4-12b-it-GGUF", name: "Gemma 4 12B", blurb: "Google's open model. Quick on a mid-size card.", minGb: 16 },
  { repo: "unsloth/Qwen3.5-9B-GGUF", name: "Qwen3.5 9B", blurb: "Small, fast and cheap to run.", minGb: 12 },
  { repo: "mradermacher/Huihui-Qwen3.5-9B-abliterated-GGUF", name: "Qwen3.5 9B Abliterated", blurb: "Qwen3.5 9B with its refusals removed.", minGb: 12, uncensored: true },
];
