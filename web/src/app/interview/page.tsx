"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Question } from "@/lib/interview/bank";
import {
  PROFILES,
  buildInterview,
  gradeAnswer,
  rememberQuestions,
  verdictFor,
  type Graded,
  type InterviewCandidate,
  type Verdict,
} from "@/lib/interview/engine";

const MAX_WARNINGS = 5;
const HISTORY_KEY = "jobbot.interview.history";

type Stage = "setup" | "room" | "done";
type Warning = { at: number; kind: string; text: string; q: number };
type Answer = { q: Question; text: string; graded: Graded; seconds: number };
type HistoryRow = { at: string; cid: InterviewCandidate; percent: number; verdict: Verdict; warnings: number; questions: number };

// ---- minimal Web Speech API typing (not in lib.dom for every TS version) ----
type SpeechAlt = { transcript: string };
type SpeechRes = { isFinal: boolean; 0: SpeechAlt; length: number };
type SpeechEvt = { resultIndex: number; results: { length: number; [i: number]: SpeechRes } };
type Recognizer = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: SpeechEvt) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type FaceDetectorCtor = new (opts?: { fastMode?: boolean; maxDetectedFaces?: number }) => {
  detect: (src: HTMLVideoElement) => Promise<unknown[]>;
};

function recognizerCtor(): (new () => Recognizer) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function pickVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !window.speechSynthesis) return null;
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang === "en-IN") ??
    voices.find((v) => /google.*english/i.test(v.name) && v.lang.startsWith("en")) ??
    voices.find((v) => v.lang.startsWith("en-GB")) ??
    voices.find((v) => v.lang.startsWith("en")) ??
    null
  );
}

function loadHistory(): HistoryRow[] {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]") as HistoryRow[];
  } catch {
    return [];
  }
}

const fmt = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;

export default function InterviewPage() {
  const [stage, setStage] = useState<Stage>("setup");
  const [cid, setCid] = useState<InterviewCandidate>("harshank");
  const [count, setCount] = useState(8);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [idx, setIdx] = useState(0);
  const [answer, setAnswer] = useState("");
  const [interim, setInterim] = useState("");
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [warnings, setWarnings] = useState<Warning[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [left, setLeft] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [terminated, setTerminated] = useState(false);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [fullscreen, setFullscreen] = useState(false);
  const [micSupported, setMicSupported] = useState(true);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recRef = useRef<Recognizer | null>(null);
  const wantListenRef = useRef(false);
  const lastWarnRef = useRef<Record<string, number>>({});
  const stageRef = useRef<Stage>("setup");
  const idxRef = useRef(0);
  const answerRef = useRef("");
  const startedAtRef = useRef(0);
  const warnCountRef = useRef(0);
  const finishRef = useRef<(early?: boolean) => void>(() => {});

  useEffect(() => {
    stageRef.current = stage;
  }, [stage]);
  useEffect(() => {
    idxRef.current = idx;
  }, [idx]);
  useEffect(() => {
    answerRef.current = answer;
  }, [answer]);
  useEffect(() => {
    setHistory(loadHistory());
    setMicSupported(!!recognizerCtor());
    window.speechSynthesis?.getVoices();
  }, []);

  // ------------------------------------------------------------- speech ---
  const stopListening = useCallback(() => {
    wantListenRef.current = false;
    try {
      recRef.current?.abort();
    } catch {
      /* already stopped */
    }
    setListening(false);
    setInterim("");
  }, []);

  const startListening = useCallback(() => {
    const Ctor = recognizerCtor();
    if (!Ctor || stageRef.current !== "room") return;
    wantListenRef.current = true;
    if (!recRef.current) {
      const rec = new Ctor();
      rec.lang = "en-IN";
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (e) => {
        let finalText = "";
        let interimText = "";
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i]!;
          if (r.isFinal) finalText += r[0].transcript;
          else interimText += r[0].transcript;
        }
        if (finalText.trim()) setAnswer((prev) => `${prev}${prev && !prev.endsWith(" ") ? " " : ""}${finalText.trim()}`);
        setInterim(interimText);
      };
      rec.onend = () => {
        setListening(false);
        if (wantListenRef.current && stageRef.current === "room") {
          setTimeout(() => {
            if (!wantListenRef.current) return;
            try {
              recRef.current?.start();
              setListening(true);
            } catch {
              /* start races are harmless */
            }
          }, 250);
        }
      };
      rec.onerror = (e) => {
        if (e.error === "not-allowed" || e.error === "service-not-allowed") {
          wantListenRef.current = false;
          setError("Microphone speech-to-text is blocked - type your answers in the box instead.");
        }
      };
      recRef.current = rec;
    }
    try {
      recRef.current.start();
      setListening(true);
    } catch {
      /* already running */
    }
  }, []);

  const speak = useCallback(
    (text: string, then?: () => void) => {
      const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
      stopListening();
      if (!synth) {
        then?.();
        return;
      }
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      const v = pickVoice();
      if (v) u.voice = v;
      u.rate = 1;
      u.pitch = 1;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        setSpeaking(false);
        then?.();
      };
      u.onstart = () => setSpeaking(true);
      u.onend = finish;
      u.onerror = finish;
      // Safety net: some browsers never fire onend.
      setTimeout(finish, Math.min(30000, 2500 + text.length * 75));
      synth.speak(u);
    },
    [stopListening],
  );

  // ----------------------------------------------------------- warnings ---
  const warn = useCallback(
    (kind: string, text: string) => {
      if (stageRef.current !== "room") return;
      const now = Date.now();
      if (now - (lastWarnRef.current[kind] ?? 0) < 8000) return;
      lastWarnRef.current[kind] = now;
      warnCountRef.current += 1;
      const n = warnCountRef.current;
      setWarnings((w) => [...w, { at: now, kind, text, q: idxRef.current + 1 }]);
      setToast(`Warning ${n}/${MAX_WARNINGS}: ${text}`);
      setTimeout(() => setToast(null), 4500);
      if (n === 1) {
        const synth = window.speechSynthesis;
        if (synth && !synth.speaking) {
          const u = new SpeechSynthesisUtterance("Warning. Please stay on the interview and do not use outside help.");
          const v = pickVoice();
          if (v) u.voice = v;
          synth.speak(u);
        }
      }
      if (n >= MAX_WARNINGS) {
        setTerminated(true);
        finishRef.current(true);
      }
    },
    [],
  );

  // Tab switch, window blur, fullscreen exit, copy/paste shortcuts.
  useEffect(() => {
    if (stage !== "room") return;
    const onVis = () => {
      if (document.hidden) warn("tab", "You switched tabs or minimised the window.");
    };
    const onBlur = () => {
      setTimeout(() => {
        if (!document.hidden && !document.hasFocus()) warn("blur", "You left the interview window (another app or window got focus).");
      }, 300);
    };
    const onFs = () => {
      const fs = !!document.fullscreenElement;
      setFullscreen(fs);
      if (!fs) warn("fullscreen", "You exited full screen.");
    };
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && ["c", "v", "x", "t", "n", "tab"].includes(k)) {
        e.preventDefault();
        warn("shortcut", `Keyboard shortcut ${e.metaKey ? "Cmd" : "Ctrl"}+${k.toUpperCase()} is not allowed.`);
      }
      if (k === "printscreen" || k === "f12") {
        e.preventDefault();
        warn("shortcut", "Screenshots / developer tools are not allowed.");
      }
    };
    const block = (e: Event) => e.preventDefault();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", onBlur);
    document.addEventListener("fullscreenchange", onFs);
    window.addEventListener("keydown", onKey);
    document.addEventListener("contextmenu", block);
    document.addEventListener("copy", block);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("fullscreenchange", onFs);
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("contextmenu", block);
      document.removeEventListener("copy", block);
    };
  }, [stage, warn]);

  // Camera watch: track ended, face count (FaceDetector when available), covered camera.
  useEffect(() => {
    if (stage !== "room") return;
    const stream = streamRef.current;
    const track = stream?.getVideoTracks()[0];
    const onEnded = () => warn("camera", "Your camera was turned off.");
    track?.addEventListener("ended", onEnded);
    const FD = (window as unknown as { FaceDetector?: FaceDetectorCtor }).FaceDetector;
    const detector = FD ? new FD({ fastMode: true, maxDetectedFaces: 3 }) : null;
    const canvas = document.createElement("canvas");
    canvas.width = 32;
    canvas.height = 24;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    let noFace = 0;
    let dark = 0;
    let busy = false;
    const timer = setInterval(async () => {
      const video = videoRef.current;
      if (!video || video.readyState < 2 || busy) return;
      busy = true;
      try {
        if (track && (!track.enabled || track.readyState === "ended" || track.muted)) {
          warn("camera", "Your camera is off or blocked - keep it on for the whole interview.");
        }
        if (ctx) {
          ctx.drawImage(video, 0, 0, 32, 24);
          const px = ctx.getImageData(0, 0, 32, 24).data;
          let sum = 0;
          for (let i = 0; i < px.length; i += 4) sum += px[i]! + px[i + 1]! + px[i + 2]!;
          const avg = sum / (px.length / 4) / 3;
          dark = avg < 16 ? dark + 1 : 0;
          if (dark >= 3) {
            warn("dark", "Camera looks covered or the room is too dark.");
            dark = 0;
          }
        }
        if (detector) {
          const faces = await detector.detect(video);
          if (faces.length > 1) warn("faces", "More than one person is visible on camera.");
          noFace = faces.length === 0 ? noFace + 1 : 0;
          if (noFace >= 4) {
            warn("noface", "No face visible - please stay in front of the camera.");
            noFace = 0;
          }
        }
      } catch {
        /* detector hiccup - ignore */
      } finally {
        busy = false;
      }
    }, 1200);
    return () => {
      clearInterval(timer);
      track?.removeEventListener("ended", onEnded);
    };
  }, [stage, warn]);

  // ------------------------------------------------------------- flow ---
  const askQuestion = useCallback(
    (qs: Question[], i: number) => {
      const q = qs[i];
      if (!q) return;
      setIdx(i);
      setAnswer("");
      setInterim("");
      setLeft(q.seconds ?? 120);
      startedAtRef.current = Date.now();
      const intro = i === 0 ? `Hello ${PROFILES[cid].name.split(" ")[0]}. I am your AI interviewer. ` : "";
      speak(`${intro}Question ${i + 1}. ${q.text}`, () => {
        startedAtRef.current = Date.now();
        startListening();
      });
    },
    [cid, speak, startListening],
  );

  const releaseMedia = useCallback(() => {
    stopListening();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }, [stopListening]);

  const finish = useCallback(
    (early = false) => {
      stopListening();
      window.speechSynthesis?.cancel();
      setAnswers((prev) => {
        let all = prev;
        // grade the question that was open when the interview ended
        const open = questions[idxRef.current];
        if (open && !prev.some((a) => a.q.id === open.id)) {
          const text = answerRef.current;
          all = [...prev, { q: open, text, graded: gradeAnswer(open, text), seconds: Math.round((Date.now() - startedAtRef.current) / 1000) }];
        }
        const total = questions.length || 1;
        const percent = Math.round((all.reduce((s, a) => s + a.graded.score, 0) / total) * 10);
        const verdict = verdictFor(percent, warnCountRef.current, MAX_WARNINGS);
        const row: HistoryRow = { at: new Date().toISOString(), cid, percent, verdict, warnings: warnCountRef.current, questions: total };
        const next = [row, ...loadHistory()].slice(0, 20);
        try {
          localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        setHistory(next);
        rememberQuestions(questions.map((q) => q.id));
        setTimeout(() => {
          const msg = early
            ? `The interview was stopped because of ${MAX_WARNINGS} integrity warnings. Your result is flagged.`
            : `The interview is complete. Your score is ${percent} percent. Result: ${verdict.toLowerCase()}.`;
          const u = new SpeechSynthesisUtterance(msg);
          const v = pickVoice();
          if (v) u.voice = v;
          window.speechSynthesis?.speak(u);
        }, 400);
        return all;
      });
      releaseMedia();
      setStage("done");
    },
    [cid, questions, releaseMedia, stopListening],
  );

  useEffect(() => {
    finishRef.current = finish;
  }, [finish]);

  const submitAnswer = useCallback(() => {
    if (stageRef.current !== "room") return;
    const q = questions[idxRef.current];
    if (!q) return;
    stopListening();
    const text = `${answerRef.current} ${interim}`.trim();
    const graded = gradeAnswer(q, text);
    setAnswers((prev) => [...prev.filter((a) => a.q.id !== q.id), { q, text, graded, seconds: Math.round((Date.now() - startedAtRef.current) / 1000) }]);
    if (idxRef.current + 1 >= questions.length) {
      answerRef.current = text;
      setTimeout(() => finishRef.current(false), 50);
    } else {
      askQuestion(questions, idxRef.current + 1);
    }
  }, [askQuestion, interim, questions, stopListening]);

  // per-question countdown (starts once the AI finished speaking)
  useEffect(() => {
    if (stage !== "room" || speaking) return;
    if (left <= 0) {
      submitAnswer();
      return;
    }
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [stage, speaking, left, submitAnswer]);

  useEffect(() => () => releaseMedia(), [releaseMedia]);

  const start = async () => {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" }, audio: true });
      streamRef.current = stream;
    } catch {
      setError("Camera and microphone access is required for the interview. Allow both in the browser and try again.");
      return;
    }
    try {
      await document.documentElement.requestFullscreen();
      setFullscreen(true);
    } catch {
      setFullscreen(false);
    }
    const qs = buildInterview(cid, count);
    setQuestions(qs);
    setAnswers([]);
    setWarnings([]);
    warnCountRef.current = 0;
    lastWarnRef.current = {};
    setTerminated(false);
    setStage("room");
    stageRef.current = "room";
    setTimeout(() => {
      if (videoRef.current && streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
        videoRef.current.play().catch(() => {});
      }
      askQuestion(qs, 0);
    }, 150);
  };

  const onType = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const next = e.target.value;
    if (next.length - answer.length > 40) warn("burst", "A large block of text appeared at once (pasted or auto-typed).");
    setAnswer(next);
  };

  // ----------------------------------------------------------- results ---
  const summary = useMemo(() => {
    const total = questions.length || 1;
    const percent = Math.round((answers.reduce((s, a) => s + a.graded.score, 0) / total) * 10);
    return { percent, verdict: verdictFor(percent, warnings.length, MAX_WARNINGS) };
  }, [answers, questions.length, warnings.length]);

  const q = questions[idx];
  const profile = PROFILES[cid];
  const accent = cid === "divya" ? "teal" : "indigo";

  // ------------------------------------------------------------- render ---
  if (stage === "setup") {
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-100">AI Interview</h1>
          <p className="mt-1 text-sm text-zinc-400">
            A mock technical interview built from the candidate&apos;s own resume. The AI asks questions out loud, you answer by
            speaking (or typing), and at the end every answer is scored with the points you covered, what you missed and the
            mistakes made. Questions are picked at random every time. Free - runs fully in your browser.
          </p>
        </div>

        <div className="card space-y-5 p-5">
          <div>
            <div className="label-caps mb-2">Candidate</div>
            <div className="grid grid-cols-2 gap-3">
              {(Object.keys(PROFILES) as InterviewCandidate[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setCid(id)}
                  className={`rounded-xl border p-3 text-left transition-colors ${
                    cid === id
                      ? id === "divya"
                        ? "border-teal-500/60 bg-teal-500/10"
                        : "border-indigo-500/60 bg-indigo-500/10"
                      : "border-zinc-800 bg-zinc-900 hover:border-zinc-700"
                  }`}
                >
                  <div className="font-medium text-zinc-100">{PROFILES[id].name}</div>
                  <div className="text-xs text-zinc-400">
                    {PROFILES[id].role} · {PROFILES[id].years} · {PROFILES[id].company}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="label-caps mb-2">Number of questions</div>
            <div className="flex gap-2">
              {[5, 8, 10].map((n) => (
                <button key={n} type="button" onClick={() => setCount(n)} className={count === n ? "btn bg-zinc-100 text-zinc-900" : "btn-ghost"}>
                  {n} questions
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs leading-relaxed text-amber-200/90">
            <div className="mb-1 font-semibold text-amber-200">Interview rules (monitored)</div>
            Camera and microphone stay on · stay in full screen · do not switch tabs or apps · no copy/paste · only you in
            front of the camera. Each violation gives a warning; {MAX_WARNINGS} warnings ends the interview and flags the result.
          </div>

          {!micSupported && (
            <div className="text-xs text-zinc-400">
              This browser has no speech-to-text, so you will type answers. Chrome or Edge gives the best (voice) experience.
            </div>
          )}
          {error && <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">{error}</div>}

          <button type="button" onClick={start} className={`btn w-full py-3 text-base ${accent === "teal" ? "bg-teal-500 text-zinc-950 hover:bg-teal-400" : "bg-indigo-500 text-white hover:bg-indigo-400"}`}>
            Start interview for {profile.name.split(" ")[0]}
          </button>
        </div>

        {history.length > 0 && (
          <div className="card p-5">
            <div className="label-caps mb-3">Past interviews (this browser)</div>
            <div className="space-y-1.5 text-sm">
              {history.slice(0, 8).map((h) => (
                <div key={h.at} className="flex items-center justify-between gap-3 text-zinc-300">
                  <span className="text-zinc-500">{new Date(h.at).toLocaleString()}</span>
                  <span>{PROFILES[h.cid]?.name ?? h.cid}</span>
                  <span className="num">{h.percent}%</span>
                  <VerdictPill verdict={h.verdict} />
                  <span className="text-xs text-zinc-500">{h.warnings} warnings</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (stage === "done") {
    return (
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="card flex flex-wrap items-center gap-6 p-6">
          <div>
            <div className="label-caps">Interview result · {profile.name}</div>
            <div className="mt-1 flex items-baseline gap-3">
              <span className="num text-5xl font-semibold text-zinc-100">{summary.percent}%</span>
              <VerdictPill verdict={summary.verdict} big />
            </div>
            <div className="mt-2 text-sm text-zinc-400">
              {answers.length}/{questions.length} answered · {warnings.length} integrity warning{warnings.length === 1 ? "" : "s"} · pass mark 60%
              {terminated && " · stopped early for cheating warnings"}
            </div>
          </div>
          <div className="ml-auto flex gap-2 print:hidden">
            <button type="button" className="btn-ghost" onClick={() => window.print()}>
              Print / save PDF
            </button>
            <button type="button" className="btn bg-zinc-100 text-zinc-900 hover:bg-white" onClick={() => setStage("setup")}>
              New interview (new questions)
            </button>
          </div>
        </div>

        {warnings.length > 0 && (
          <div className="card border-red-500/30 p-5">
            <div className="label-caps mb-2 text-red-300">Integrity log</div>
            <ul className="space-y-1 text-sm text-red-200/90">
              {warnings.map((w, i) => (
                <li key={i}>
                  Q{w.q} · {new Date(w.at).toLocaleTimeString()} · {w.text}
                </li>
              ))}
            </ul>
          </div>
        )}

        {questions.map((qq, i) => {
          const a = answers.find((x) => x.q.id === qq.id);
          const g = a?.graded;
          const score = g?.score ?? 0;
          return (
            <div key={qq.id} className="card space-y-3 p-5">
              <div className="flex items-start gap-3">
                <span className="label-caps mt-1 shrink-0">Q{i + 1} · {qq.topic}</span>
                <div className="flex-1 font-medium text-zinc-100">{qq.text}</div>
                <span className={`num shrink-0 rounded-lg px-2 py-1 text-sm font-semibold ${score >= 7 ? "bg-emerald-500/15 text-emerald-300" : score >= 5 ? "bg-amber-500/15 text-amber-300" : "bg-red-500/15 text-red-300"}`}>
                  {score}/10
                </span>
              </div>
              <div className="rounded-lg bg-zinc-950/60 p-3 text-sm text-zinc-300">
                <div className="label-caps mb-1">Your answer</div>
                {a?.text ? a.text : <span className="text-zinc-500">No answer.</span>}
              </div>
              {g && (
                <div className="grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <div className="label-caps mb-1 text-emerald-400">Covered</div>
                    {g.covered.length ? g.covered.map((c) => <div key={c} className="text-emerald-200/90">✓ {c}</div>) : <div className="text-zinc-500">Nothing from the key points.</div>}
                  </div>
                  <div>
                    <div className="label-caps mb-1 text-red-400">Missed / mistakes</div>
                    {g.missed.map((m) => <div key={m} className="text-red-200/90">✗ {m}</div>)}
                    {g.mistakes.filter((m) => !m.startsWith("Did not cover")).map((m) => <div key={m} className="text-amber-200/90">! {m}</div>)}
                  </div>
                </div>
              )}
              <details className="text-sm">
                <summary className="cursor-pointer text-zinc-400 hover:text-zinc-200">Model answer</summary>
                <p className="mt-2 text-zinc-300">{qq.model}</p>
              </details>
            </div>
          );
        })}
      </div>
    );
  }

  // ---------------------------------------------------------------- room ---
  const lowTime = left <= 20;
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-zinc-950 p-4 select-none">
      <div className="mb-3 flex items-center gap-3">
        <span className="text-sm font-semibold text-zinc-100">AI Interview · {profile.name}</span>
        <span className="pill bg-zinc-800 text-zinc-300 ring-zinc-700">
          Question {idx + 1} / {questions.length}
        </span>
        <span className={`pill num ${lowTime ? "bg-red-500/15 text-red-300 ring-red-500/30" : "bg-zinc-800 text-zinc-300 ring-zinc-700"}`}>⏱ {fmt(left)}</span>
        <span className={`pill ${warnings.length ? "bg-red-500/15 text-red-300 ring-red-500/30" : "bg-emerald-500/10 text-emerald-300 ring-emerald-500/25"}`}>
          {warnings.length ? `⚠ ${warnings.length}/${MAX_WARNINGS} warnings` : "✓ No warnings"}
        </span>
        {!fullscreen && (
          <button type="button" className="btn-ghost py-1 text-xs" onClick={() => document.documentElement.requestFullscreen().then(() => setFullscreen(true)).catch(() => {})}>
            Return to full screen
          </button>
        )}
        <button type="button" className="btn-ghost ml-auto py-1 text-xs" onClick={() => finish(false)}>
          End interview
        </button>
      </div>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-2">
        {/* AI side */}
        <div className="card flex min-h-0 flex-col p-5">
          <div className="flex flex-1 flex-col items-center justify-center gap-4">
            <AiAvatar speaking={speaking} accent={accent} />
            <div className="text-xs text-zinc-500">{speaking ? "AI interviewer is speaking…" : listening ? "Listening to your answer…" : "Your turn - answer below"}</div>
          </div>
          <div className={`rounded-xl border p-4 ${accent === "teal" ? "border-teal-500/30 bg-teal-500/5" : "border-indigo-500/30 bg-indigo-500/5"}`}>
            <div className="label-caps mb-1">
              Question {idx + 1} · {q?.topic}
            </div>
            <div className="text-lg leading-snug text-zinc-100">{q?.text}</div>
          </div>
          <button type="button" className="btn-ghost mt-3 self-start py-1 text-xs" onClick={() => q && speak(q.text, startListening)}>
            🔊 Repeat question
          </button>
        </div>

        {/* Candidate side */}
        <div className="card flex min-h-0 flex-col p-5">
          <div className="relative overflow-hidden rounded-xl bg-black">
            <video ref={videoRef} muted playsInline autoPlay className="aspect-video w-full -scale-x-100 object-cover" />
            <span className="pill absolute left-3 top-3 bg-red-600/90 text-white ring-red-400/40">
              <span className="live-dot h-1.5 w-1.5 rounded-full bg-white" /> REC · {profile.name.split(" ")[0]}
            </span>
            {listening && <span className="pill absolute right-3 top-3 bg-emerald-600/90 text-white ring-emerald-400/40">🎙 mic on</span>}
          </div>
          <div className="mt-3 flex min-h-0 flex-1 flex-col">
            <div className="label-caps mb-1">Your answer (speak - it is transcribed live - or type)</div>
            <textarea
              value={answer}
              onChange={onType}
              onPaste={(e) => {
                e.preventDefault();
                warn("paste", "Pasting text is not allowed.");
              }}
              onDrop={(e) => e.preventDefault()}
              spellCheck={false}
              autoComplete="off"
              className="min-h-28 flex-1 resize-none rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-sm text-zinc-100 outline-none select-text focus:border-zinc-600"
              placeholder={speaking ? "Wait for the question…" : "Start speaking, or type your answer here…"}
            />
            {interim && <div className="mt-1 text-sm italic text-zinc-500">{interim}</div>}
            <div className="mt-3 flex items-center gap-2">
              {micSupported && (
                <button type="button" className="btn-ghost" onClick={() => (listening ? stopListening() : startListening())} disabled={speaking}>
                  {listening ? "Pause mic" : "Resume mic"}
                </button>
              )}
              <span className="text-xs text-zinc-500 num">{answer.trim() ? answer.trim().split(/\s+/).length : 0} words</span>
              <button
                type="button"
                onClick={submitAnswer}
                disabled={speaking}
                className={`btn ml-auto ${accent === "teal" ? "bg-teal-500 text-zinc-950 hover:bg-teal-400" : "bg-indigo-500 text-white hover:bg-indigo-400"}`}
              >
                {idx + 1 >= questions.length ? "Submit & finish" : "Submit answer →"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {toast && (
        <div className="pointer-events-none fixed inset-x-0 top-16 z-[60] mx-auto w-fit max-w-xl rounded-xl border border-red-500/50 bg-red-950/95 px-5 py-3 text-sm font-medium text-red-100 shadow-2xl">
          ⚠ {toast}
        </div>
      )}
      {error && <div className="mt-2 text-xs text-amber-300">{error}</div>}
    </div>
  );
}

function VerdictPill({ verdict, big = false }: { verdict: Verdict; big?: boolean }) {
  const cls =
    verdict === "STRONG PASS"
      ? "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30"
      : verdict === "PASS"
        ? "bg-emerald-500/10 text-emerald-200 ring-emerald-500/25"
        : verdict === "FLAGGED"
          ? "bg-red-600/20 text-red-200 ring-red-500/40"
          : "bg-red-500/10 text-red-300 ring-red-500/25";
  return <span className={`pill ${cls} ${big ? "px-3 py-1 text-sm" : ""}`}>{verdict}</span>;
}

function AiAvatar({ speaking, accent }: { speaking: boolean; accent: "teal" | "indigo" }) {
  const ring = accent === "teal" ? "from-teal-400 to-cyan-600" : "from-indigo-400 to-violet-600";
  return (
    <div className="relative">
      <div className={`absolute inset-0 rounded-full bg-gradient-to-br ${ring} blur-2xl transition-opacity duration-300 ${speaking ? "opacity-60" : "opacity-20"}`} />
      <div className={`relative flex h-40 w-40 items-center justify-center rounded-full bg-gradient-to-br ${ring} p-1`}>
        <div className="flex h-full w-full flex-col items-center justify-center gap-4 rounded-full bg-zinc-950">
          <div className="flex gap-7">
            <span className="h-3 w-3 animate-pulse rounded-full bg-zinc-100" />
            <span className="h-3 w-3 animate-pulse rounded-full bg-zinc-100" />
          </div>
          <div className="flex h-6 items-end gap-1">
            {[0, 1, 2, 3, 4].map((i) => (
              <span
                key={i}
                className="w-1.5 rounded-full bg-zinc-100"
                style={{
                  height: speaking ? undefined : 4,
                  animation: speaking ? `ai-talk 0.${5 + i}s ease-in-out ${i * 0.07}s infinite alternate` : "none",
                }}
              />
            ))}
          </div>
        </div>
      </div>
      <div className="mt-3 text-center text-sm font-medium text-zinc-300">AI Interviewer</div>
    </div>
  );
}
