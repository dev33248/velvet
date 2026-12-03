import type { Recommendation } from "./sizing";

// Plain wording used when Gemini is off or fails.
export function plainReply(r: Recommendation): string {
  const cards = r.count === 1 ? `one ${r.gpu.name}` : `${r.count} x ${r.gpu.name}`;
  return `${r.why} I'd go with ${cards} running the ${r.setup.name.toLowerCase()} setup. For ${r.hours} hours that comes to about $${r.totalUsd.toFixed(2)}.`;
}

// Gemini only rewrites the explanation. The GPU, count and price are fixed
// before it is called and it is told not to change them.
export async function explain(userText: string, r: Recommendation): Promise<string> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return plainReply(r);
  const model = process.env.GEMINI_MODEL || "gemini-3.6-flash";
  const prompt = [
    "You are Velvet, a friendly assistant that rents GPUs. Reply in two short sentences, plain English, no markdown.",
    "Explain why this recommendation fits what the customer asked for. Use only the facts given.",
    "Never change or invent a GPU, count, price or time. Say 'GPU memory', never 'VRAM'. Do not promise speed or uptime.",
    `Customer said: ${JSON.stringify(userText.slice(0, 600))}`,
    `Recommendation: ${JSON.stringify({ gpu: r.gpu.name, count: r.count, gpuMemoryGbEach: r.gpu.memoryGb, setup: r.setup.name, hours: r.hours, totalUsd: r.totalUsd, reason: r.why })}`,
  ].join("\n");
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 1000, temperature: 0.4 } }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      console.warn(`Gemini ${model} returned ${res.status}; using built-in wording.`);
      return plainReply(r);
    }
    const data = await res.json();
    const text: string | undefined = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    return text?.trim() || plainReply(r);
  } catch (e) {
    console.warn(`Gemini call failed: ${e instanceof Error ? e.message : e}`);
    return plainReply(r);
  }
}
