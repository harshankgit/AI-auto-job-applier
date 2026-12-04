"use client";

// Free, in-browser speech-to-text fallback (OpenAI Whisper running locally via
// transformers.js / WebAssembly). Used when the browser's live speech
// recognition hears nothing - Brave, Firefox, flaky networks, blocked Google
// speech service. The model downloads once (~75 MB) and is cached by the browser;
// audio never leaves the device.

const CDN = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2";
const MODEL = "Xenova/whisper-base.en";

type Asr = (audio: Float32Array, opts: Record<string, unknown>) => Promise<{ text?: string } | { text?: string }[]>;

let loading: Promise<Asr> | null = null;

export function loadWhisper(): Promise<Asr> {
  if (!loading) {
    loading = (async () => {
      const mod = (await import(/* webpackIgnore: true */ CDN)) as {
        pipeline: (task: string, model: string, opts?: Record<string, unknown>) => Promise<Asr>;
        env: { allowLocalModels: boolean };
      };
      mod.env.allowLocalModels = false;
      return mod.pipeline("automatic-speech-recognition", MODEL, { dtype: "q8", device: "wasm" });
    })();
    loading.catch(() => {
      loading = null; // allow a retry later
    });
  }
  return loading;
}

async function toMono16k(blob: Blob): Promise<Float32Array> {
  const buf = await blob.arrayBuffer();
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  try {
    const decoded = await ctx.decodeAudioData(buf);
    const frames = Math.ceil(decoded.duration * 16000);
    const off = new OfflineAudioContext(1, Math.max(1, frames), 16000);
    const src = off.createBufferSource();
    src.buffer = decoded;
    src.connect(off.destination);
    src.start();
    const out = await off.startRendering();
    return out.getChannelData(0);
  } finally {
    ctx.close().catch(() => {});
  }
}

/** Transcribe a recorded answer. Returns "" when nothing intelligible was said. */
export async function transcribe(blob: Blob): Promise<string> {
  if (!blob.size) return "";
  const [asr, audio] = await Promise.all([loadWhisper(), toMono16k(blob)]);
  // ignore near-silent recordings (Whisper hallucinates on silence)
  let peak = 0;
  for (let i = 0; i < audio.length; i += 64) peak = Math.max(peak, Math.abs(audio[i]!));
  if (peak < 0.02) return "";
  const res = await asr(audio, { chunk_length_s: 30, stride_length_s: 5 });
  const text = (Array.isArray(res) ? res.map((r) => r.text ?? "").join(" ") : res.text ?? "").trim();
  // drop Whisper's silence artefacts
  if (/^[\[(]?(blank_audio|silence|music|inaudible|no speech)[\])]?\.?$/i.test(text)) return "";
  return fixTerms(text.replace(/\[[^\]]*\]|\([^)]*\)|\*[^*]*\*|♪/g, " ").replace(/\s+/g, " ").trim());
}

// Whisper often mishears developer jargon; map the usual slips back.
const FIXES: [RegExp, string][] = [
  [/\b(murn|mern|mirn|myrn|merin|murren)[\s-]?stack\b/gi, "MERN stack"],
  [/\b(fongo|mungo|mango|mongo)[\s-]?(db|d\.b\.|dB)\b/gi, "MongoDB"],
  [/\bmongoose\b/gi, "Mongoose"],
  [/\bnode[\s.]?js\b|\bnode jay ?s\b/gi, "Node.js"],
  [/\bnext[\s.]?js\b|\bnext jay ?s\b/gi, "Next.js"],
  [/\breact[\s.]?js\b/gi, "React"],
  [/\bre[\s-]?ducks?\b|\bredox\b/gi, "Redux"],
  [/\bexpress[\s.]?js\b/gi, "Express"],
  [/\btype ?script\b/gi, "TypeScript"],
  [/\bjava ?script\b/gi, "JavaScript"],
  [/\bj\.? ?w\.? ?t\.?(?=\s|$|[,.])/gi, "JWT"],
  [/\bapis\b/gi, "APIs"],
  [/\buse ?effect\b/gi, "useEffect"],
  [/\buse ?state\b/gi, "useState"],
  [/\buse ?memo\b/gi, "useMemo"],
  [/\buse ?callback\b/gi, "useCallback"],
  [/\bc[\s-]?mar[\s-]?i[\s-]?x\b/gi, "CMARIX"],
  [/\binfo ?take\b|\binfo ?tech\b/gi, "Infotech"],
  [/\bethera\b|\bethara\b|\bitara\b/gi, "Ethara"],
  [/\bsuper ?base\b/gi, "Supabase"],
  [/\btail ?wind\b/gi, "Tailwind"],
];

export function fixTerms(text: string): string {
  let out = text;
  for (const [re, to] of FIXES) out = out.replace(re, to);
  return out;
}
