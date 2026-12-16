import assert from "node:assert/strict";
import { test } from "node:test";
import { ModelError, planModel, quantOf, repoOf } from "../lib/hf";

test("a pasted link becomes owner/name", () => {
  assert.equal(repoOf("https://huggingface.co/unsloth/Qwen3.5-9B-GGUF"), "unsloth/Qwen3.5-9B-GGUF");
  assert.equal(repoOf("huggingface.co/unsloth/Qwen3.5-9B-GGUF/tree/main?x=1"), "unsloth/Qwen3.5-9B-GGUF");
  assert.equal(repoOf("hf.co/a/b"), "a/b");
  assert.equal(repoOf("owner/name"), "owner/name");
  assert.equal(repoOf("just-one-part"), null);
  assert.equal(repoOf("a/b; rm -rf /"), null);
});

test("the quant label comes out of a GGUF file name", () => {
  assert.equal(quantOf("Qwen3.5-9B-Q4_K_M.gguf"), "Q4_K_M");
  assert.equal(quantOf("Huihui-Qwen3.5-9B-abliterated.Q4_K_M.gguf"), "Q4_K_M");
  assert.equal(quantOf("Huihui-Qwen3.8-27B-abliterated-UD-DW-Q4_K_M.gguf"), "UD-DW-Q4_K_M");
  assert.equal(quantOf("model-BF16.gguf"), "BF16");
});

const GB = 1e9;
const gguf = { siblings: [{ rfilename: "m-Q8_0.gguf", size: 29 * GB }, { rfilename: "m-Q4_K_M.gguf", size: 16.6 * GB }, { rfilename: "m-Q2_K.gguf", size: 10 * GB }, { rfilename: "big-Q4_K_M-00001-of-00002.gguf", size: 20 * GB }] };

test("chat picks Q4_K_M when it fits, a smaller file when it doesn't, and refuses when nothing fits", () => {
  const p = planModel("o/m", gguf, "chat", 24, 1);
  assert.equal(p.file, "m-Q4_K_M.gguf");
  assert.equal(p.tag, "Q4_K_M");
  assert.equal(planModel("o/m", gguf, "chat", 16, 1).file, "m-Q2_K.gguf");
  assert.throws(() => planModel("o/m", gguf, "chat", 8, 1), ModelError);
  assert.throws(() => planModel("o/m", { siblings: [{ rfilename: "x-00001-of-00002.gguf", size: GB }] }, "chat", 24, 1), /single-file GGUF/);
});

test("the API option sizes by parameters and refuses gated models", () => {
  assert.equal(planModel("o/m", { safetensors: { total: 8e9 } }, "api", 24, 1).needGb, 22);
  assert.throws(() => planModel("o/m", { safetensors: { total: 27e9 } }, "api", 24, 1), /needs about/);
  assert.throws(() => planModel("o/m", { gated: "auto", safetensors: { total: 1e9 } }, "api", 24, 1), /gated/);
  assert.throws(() => planModel("o/m", { siblings: [] }, "api", 24, 1), /safetensors/);
});
