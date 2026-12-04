"use client";

// Free, on-device "AI judge": a small sentence-embedding model (all-MiniLM-L6-v2,
// ~23 MB, cached by the browser after the first use) compares the MEANING of the
// candidate's answer with the model answer and with every key point - so a
// correct answer phrased in your own words still gets credit, and an off-topic
// answer does not. Nothing leaves the device.

import type { Question } from "./bank";

const CDN = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2";
const MODEL = "Xenova/all-MiniLM-L6-v2";

type Tensor = { tolist: () => number[][] };
type Embedder = (texts: string[], opts: Record<string, unknown>) => Promise<Tensor>;

export type Semantic = {
  /** cosine similarity of the whole answer to the model answer (≈0 unrelated … ≈0.8 same meaning) */
  overall: number;
  /** best similarity of any answer sentence to each key point (same order as q.points) */
  perPoint: number[];
};

let loading: Promise<Embedder> | null = null;

export function loadJudge(): Promise<Embedder> {
  if (!loading) {
    loading = (async () => {
      const mod = (await import(/* webpackIgnore: true */ CDN)) as {
        pipeline: (task: string, model: string, opts?: Record<string, unknown>) => Promise<Embedder>;
        env: { allowLocalModels: boolean };
      };
      mod.env.allowLocalModels = false;
      return mod.pipeline("feature-extraction", MODEL, { dtype: "q8", device: "wasm" });
    })();
    loading.catch(() => {
      loading = null;
    });
  }
  return loading;
}

function cos(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i += 1) s += a[i]! * b[i]!; // vectors are normalised
  return s;
}

/** Sentences (and ~30-word windows for run-on speech transcripts). */
function pieces(text: string): string[] {
  const out: string[] = [];
  for (const sentence of text.split(/(?<=[.!?;])\s+|\n+/)) {
    const words = sentence.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    if (words.length <= 40) out.push(words.join(" "));
    else for (let i = 0; i < words.length; i += 20) out.push(words.slice(i, i + 30).join(" "));
  }
  return out.slice(0, 40);
}

export async function semanticJudge(q: Question, answer: string): Promise<Semantic | null> {
  const text = answer.trim();
  if (!text) return null;
  const embed = await loadJudge();
  const parts = pieces(text);
  const points = q.points.map((p) => `${p.label}. ${p.terms.slice(0, 6).join(", ")}`);
  const inputs = [text, `${q.text} ${q.model}`, ...points, ...parts];
  const vecs = (await embed(inputs, { pooling: "mean", normalize: true })).tolist();
  const whole = vecs[0]!;
  const model = vecs[1]!;
  const pointVecs = vecs.slice(2, 2 + points.length);
  const partVecs = vecs.slice(2 + points.length);
  const perPoint = pointVecs.map((pv) => Math.max(cos(whole, pv), ...partVecs.map((sv) => cos(sv, pv))));
  return { overall: cos(whole, model), perPoint };
}
