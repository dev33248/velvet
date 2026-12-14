// Shared by the site and the string collector, so both cut text up the same way.
// Numbers and prices are lifted out of a sentence before it's looked up, so
// "$5.00 runs this for about 25 hours" and "$10.00 runs this for about 2 days"
// are one entry each, not thousands.
export const LANGS: [string, string][] = [
  ["en", "English"],
  ["zh", "中文"],
  ["es", "Español"],
  ["ko", "한국어"],
  ["ru", "Русский"],
  ["tr", "Türkçe"],
];
export const NUM = /\$?\d+(?:,\d{3})*(?:\.\d+)?/g;
// Card names are lifted out too, so one entry covers every card.
export const GPU = /\b(?:RTX PRO 6000|RTX \d{4}(?: Ti| Ada)?|A100|H100|T4)\b(?: \d+ GB)?/g;
export const ATTRS = ["placeholder", "aria-label", "title"];
// Never translated: code, addresses, anything a page marks to keep.
export const SKIP = "script,style,pre,code,textarea,[data-keep],.ca,.mono";

export function keyOf(core: string): [string, string[], string[]] {
  const nums: string[] = [];
  const gpus: string[] = [];
  // Card names are held aside as a marker first, so the number pass can't touch them.
  let g = 0;
  const key = core
    .replace(GPU, (m) => (gpus.push(m), "\u0001"))
    .replace(NUM, (m) => `{${nums.push(m) - 1}}`)
    .replace(/\u0001/g, () => `{g${g++}}`);
  return [key, nums, gpus];
}

export function translate(text: string, dict: Record<string, string>): string | null {
  const core = text.trim();
  if (!core) return null;
  const [key, nums, gpus] = keyOf(core);
  const hit = dict[key];
  if (hit === undefined) return null;
  const lead = text.slice(0, text.length - text.trimStart().length);
  const trail = text.slice(text.trimEnd().length);
  return lead + hit.replace(/\{(g?)(\d+)\}/g, (_, g, i) => (g ? gpus : nums)[Number(i)] ?? "") + trail;
}
