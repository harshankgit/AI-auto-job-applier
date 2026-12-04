"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Question, Topic } from "@/lib/interview/bank";
import {
  PROFILES,
  askedCount,
  resetAsked,
  TOPIC_LABELS,
  buildInterview,
  gradeAnswer,
  rememberQuestions,
  topicsFor,
  verdictFor,
  type Difficulty,
  type Graded,
  type InterviewCandidate,
  type InterviewMode,
  type Verdict,
} from "@/lib/interview/engine";
import { loadWhisper, transcribe } from "@/lib/interview/whisper";
import { loadJudge, semanticJudge } from "@/lib/interview/judge";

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

const JUNK_VOICE = /compact|novelty|bells|boing|bubbles|cellos|whisper|zarvox|trinoids|bad news|good news|organ|jester|superstar|albert|fred|junior|ralph|kathy|wobble|grandma|grandpa|eddy|flo|reed|rocko|sandy|shelley/i;

/** English voices, best-sounding first (natural/online voices, then Google, then Indian English). */
function englishVoices(): SpeechSynthesisVoice[] {
  if (typeof window === "undefined" || !window.speechSynthesis) return [];
  const score = (v: SpeechSynthesisVoice) => {
    let s = 0;
    if (/natural|online|neural|premium|enhanced/i.test(v.name)) s += 40;
    if (/google/i.test(v.name)) s += 25;
    if (v.lang === "en-IN") s += 20;
    if (/^en-(US|GB)/i.test(v.lang)) s += 10;
    if (JUNK_VOICE.test(v.name)) s -= 100;
    return s;
  };
  return window.speechSynthesis
    .getVoices()
    .filter((v) => v.lang.toLowerCase().startsWith("en"))
    .sort((a, b) => score(b) - score(a));
}

function pickVoice(name?: string): SpeechSynthesisVoice | null {
  const voices = englishVoices();
  return (name ? voices.find((v) => v.name === name) : undefined) ?? voices[0] ?? null;
}

/** Chrome cuts long utterances off after ~15 s, so speak sentence by sentence. */
function splitSpeech(text: string): string[] {
  const sentences = text.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+/);
  const out: string[] = [];
  let cur = "";
  for (const s of sentences) {
    if (cur && (cur + " " + s).length > 170) {
      out.push(cur);
      cur = s;
    } else cur = cur ? `${cur} ${s}` : s;
  }
  if (cur) out.push(cur);
  return out.length ? out : [text];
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
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [terminated, setTerminated] = useState(false);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [fullscreen, setFullscreen] = useState(false);
  const [micSupported, setMicSupported] = useState(true);
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    setAsked(askedCount(cid));
  }, [cid, stage]);
  const [mode, setMode] = useState<InterviewMode>("mixed");
  const [difficulty, setDifficulty] = useState<Difficulty>("auto");
  const [timeLimit, setTimeLimit] = useState(-1); // -1 = suggested per question, 0 = no limit
  const [topics, setTopics] = useState<Topic[]>([]);
  const [voiceOn, setVoiceOn] = useState(true);
  const [rate, setRate] = useState(0.95);
  const [voiceName, setVoiceName] = useState("");
  const [voiceList, setVoiceList] = useState<SpeechSynthesisVoice[]>([]);
  const [lang, setLang] = useState("en-IN");
  const [micTest, setMicTest] = useState<{ on: boolean; text: string; err?: string }>({ on: false, text: "" });
  const [level, setLevel] = useState(0);
  const [confirmSkip, setConfirmSkip] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [judgeKey, setJudgeKey] = useState(0);
  const [judging, setJudging] = useState(false);
  const [judgeNote, setJudgeNote] = useState<string | null>(null);
  const answersRef = useRef<Answer[]>([]);
  const lastRowAtRef = useRef<string | null>(null);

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
  const voiceRef = useRef(true);
  const rateRef = useRef(0.95);
  const voiceNameRef = useRef("");
  const langRef = useRef("en-IN");
  const speakTokenRef = useRef(0);
  const interimRef = useRef("");
  const confirmSkipRef = useRef(false);
  const testRecRef = useRef<Recognizer | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recStartRef = useRef(0);
  const busyRef = useRef(false);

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
    voiceRef.current = voiceOn;
    rateRef.current = rate;
    voiceNameRef.current = voiceName;
    langRef.current = lang;
  }, [voiceOn, rate, voiceName, lang]);
  useEffect(() => {
    interimRef.current = interim;
  }, [interim]);
  useEffect(() => {
    setHistory(loadHistory());
    const live = !!recognizerCtor();
    setMicSupported(live);
    const synth = window.speechSynthesis;
    if (!synth) return;
    const load = () => setVoiceList(englishVoices());
    load();
    synth.addEventListener?.("voiceschanged", load);
    return () => synth.removeEventListener?.("voiceschanged", load);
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

  // Records every answer locally so it can be transcribed with free in-browser
  // Whisper when the browser's live speech-to-text hears nothing.
  const startRecording = useCallback(() => {
    const stream = streamRef.current;
    if (!stream || typeof MediaRecorder === "undefined") return;
    const audio = stream.getAudioTracks().filter((t) => t.readyState === "live");
    if (!audio.length) return;
    try {
      recorderRef.current?.state === "recording" && recorderRef.current.stop();
    } catch {
      /* ignore */
    }
    const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find((m) => MediaRecorder.isTypeSupported?.(m));
    try {
      const rec = new MediaRecorder(new MediaStream(audio), mime ? { mimeType: mime } : undefined);
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size) chunksRef.current.push(e.data);
      };
      rec.start(1000);
      recorderRef.current = rec;
      recStartRef.current = Date.now();
    } catch {
      recorderRef.current = null;
    }
  }, []);

  const stopRecording = useCallback((): Promise<Blob | null> => {
    const rec = recorderRef.current;
    recorderRef.current = null;
    if (!rec || rec.state === "inactive") return Promise.resolve(null);
    return new Promise((resolve) => {
      const done = () => resolve(new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" }));
      rec.onstop = done;
      try {
        rec.stop();
      } catch {
        done();
      }
      setTimeout(done, 1500);
    });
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
        // Live recognition failed - the recorded audio will be transcribed by Whisper instead.
        loadWhisper().catch(() => {});
        if (e.error === "not-allowed" || e.error === "service-not-allowed") {
          wantListenRef.current = false;
          setError("Live speech-to-text is blocked in this browser - your spoken answer is still recorded and transcribed when you click Answer done.");
        } else if (e.error === "audio-capture") {
          setError("No microphone found - plug one in or type your answers.");
        } else if (e.error === "network") {
          wantListenRef.current = false;
          setError("Live speech-to-text is offline - keep speaking; your answer is recorded and transcribed when you click Answer done.");
        }
      };
      recRef.current = rec;
    }
    try {
      recRef.current.lang = langRef.current;
      recRef.current.start();
      setError(null);
      setListening(true);
    } catch {
      /* already running */
    }
  }, []);

  const speak = useCallback(
    (text: string, then?: () => void) => {
      const synth = typeof window !== "undefined" ? window.speechSynthesis : null;
      stopListening();
      const token = ++speakTokenRef.current;
      if (!synth || !voiceRef.current) {
        setSpeaking(false);
        then?.();
        return;
      }
      synth.cancel();
      const parts = splitSpeech(text);
      const voice = pickVoice(voiceNameRef.current);
      let i = 0;
      let finished = false;
      const done = () => {
        if (finished || token !== speakTokenRef.current) return;
        finished = true;
        setSpeaking(false);
        then?.();
      };
      const next = () => {
        if (token !== speakTokenRef.current) return;
        const part = parts[i++];
        if (part === undefined) {
          done();
          return;
        }
        const u = new SpeechSynthesisUtterance(part);
        if (voice) {
          u.voice = voice;
          u.lang = voice.lang;
        } else u.lang = "en-IN";
        u.rate = rateRef.current;
        u.pitch = 1;
        u.volume = 1;
        let moved = false;
        let watch: ReturnType<typeof setInterval> | undefined;
        const go = () => {
          if (moved) return;
          moved = true;
          if (watch) clearInterval(watch);
          setTimeout(next, 150);
        };
        let started = false;
        u.onstart = () => {
          started = true;
        };
        u.onend = go;
        u.onerror = go;
        const began = Date.now();
        const words = part.split(/\s+/).length;
        // Watchdog: some voices never fire onend - move on once the speech engine is idle.
        watch = setInterval(() => {
          if (token !== speakTokenRef.current) {
            if (watch) clearInterval(watch);
            return;
          }
          const age = Date.now() - began;
          const idle = !synth.speaking && !synth.pending;
          // Never strand the candidate: a voice that never starts, or runs far past its
          // natural length, is skipped and the question stays on screen.
          if ((idle && age > 1500) || (!started && age > 4000) || age > 4000 + (words * 650) / rateRef.current) {
            synth.cancel();
            go();
          }
        }, 300);
        synth.resume();
        synth.speak(u);
      };
      setSpeaking(true);
      // Chrome sometimes drops an utterance queued in the same tick as cancel().
      setTimeout(next, 80);
    },
    [stopListening],
  );

  // Lets the candidate cut the voice short and start answering straight away.
  const stopSpeaking = useCallback(() => {
    speakTokenRef.current += 1;
    window.speechSynthesis?.cancel();
    setSpeaking(false);
    setTimeout(startListening, 200);
  }, [startListening]);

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
        if (synth && !synth.speaking && voiceRef.current) {
          const u = new SpeechSynthesisUtterance("Warning. Please stay on the interview and do not use outside help.");
          const v = pickVoice(voiceNameRef.current);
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
      answerRef.current = "";
      setInterim("");
      interimRef.current = "";
      setElapsed(0);
      setConfirmSkip(false);
      confirmSkipRef.current = false;
      startedAtRef.current = Date.now();
      const intro = i === 0 ? `Hello ${PROFILES[cid].name.split(" ")[0]}. I am your AI interviewer. Take your time, and click Answer done when you finish each answer. ` : "Thank you. ";
      speak(`${intro}Question ${i + 1}. ${q.text}`, () => {
        startedAtRef.current = Date.now();
        startRecording();
        setTimeout(startListening, 300);
      });
    },
    [cid, speak, startListening, startRecording],
  );

  const releaseMedia = useCallback(() => {
    stopListening();
    void stopRecording();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }, [stopListening, stopRecording]);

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
        lastRowAtRef.current = row.at;
        const next = [row, ...loadHistory()].slice(0, 20);
        try {
          localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        setHistory(next);
        rememberQuestions(questions.map((q) => q.id), cid);
        setTimeout(() => {
          const msg = early
            ? `The interview was stopped because of ${MAX_WARNINGS} integrity warnings. Your result is flagged.`
            : `The interview is complete. Your score is ${percent} percent. Result: ${verdict.toLowerCase()}.`;
          speak(msg);
        }, 400);
        return all;
      });
      releaseMedia();
      setStage("done");
      setJudgeKey((k) => k + 1);
    },
    [cid, questions, releaseMedia, speak, stopListening],
  );

  useEffect(() => {
    finishRef.current = finish;
  }, [finish]);

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  // After the interview: the on-device AI judge re-checks every answer by MEANING
  // (not only keywords) and explains each score.
  useEffect(() => {
    if (!judgeKey) return;
    let cancelled = false;
    (async () => {
      await new Promise((r) => setTimeout(r, 80));
      const list = answersRef.current;
      if (!list.some((a) => a.text.trim())) return;
      setJudging(true);
      setJudgeNote(null);
      const out: Answer[] = [];
      let used = 0;
      for (const a of list) {
        if (cancelled) return;
        let sem = null;
        if (a.text.trim()) {
          try {
            sem = await semanticJudge(a.q, a.text);
          } catch {
            sem = null;
          }
        }
        if (sem) used += 1;
        out.push(sem ? { ...a, graded: gradeAnswer(a.q, a.text, sem) } : a);
      }
      if (cancelled) return;
      setAnswers(out);
      if (!used) setJudgeNote("The AI judge model could not load in this browser, so answers were checked with the keyword rubric only.");
      const total = questions.length || 1;
      const percent = Math.round((out.reduce((s, a) => s + a.graded.score, 0) / total) * 10);
      const verdict = verdictFor(percent, warnCountRef.current, MAX_WARNINGS);
      const rows = loadHistory().map((r) => (r.at === lastRowAtRef.current ? { ...r, percent, verdict } : r));
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(rows));
      } catch {
        /* ignore */
      }
      setHistory(rows);
      setJudging(false);
    })();
    return () => {
      cancelled = true;
      setJudging(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [judgeKey]);

  // Moves on ONLY when the candidate clicks "Answer done" - never on a timer.
  const submitAnswer = useCallback(async () => {
    if (stageRef.current !== "room" || busyRef.current) return;
    const q = questions[idxRef.current];
    if (!q) return;
    let text = `${answerRef.current} ${interimRef.current}`.trim();
    const liveWords = text ? text.split(/\s+/).length : 0;
    const spokeFor = recStartRef.current ? (Date.now() - recStartRef.current) / 1000 : 0;
    // Live speech-to-text missed the answer (or most of it): transcribe the recording.
    if (recorderRef.current && (liveWords < 4 || liveWords < spokeFor * 0.4)) {
      busyRef.current = true;
      setTranscribing(true);
      stopListening();
      try {
        const blob = await stopRecording();
        if (blob && blob.size > 2000) {
          const heard = await transcribe(blob);
          const heardWords = heard ? heard.split(/\s+/).length : 0;
          if (liveWords < 4) text = `${text} ${heard}`.trim();
          else if (heardWords > liveWords * 1.2) text = heard;
          if (text) {
            setAnswer(text);
            answerRef.current = text;
          }
        }
      } catch {
        setError("Could not transcribe the recording on this device - type your answer in the box, then click Answer done.");
      } finally {
        busyRef.current = false;
        setTranscribing(false);
      }
      if (stageRef.current !== "room") return;
    }
    if (!text && !confirmSkipRef.current) {
      confirmSkipRef.current = true;
      setConfirmSkip(true);
      // keep capturing: the candidate may still speak
      startRecording();
      startListening();
      return;
    }
    stopListening();
    void stopRecording();
    const graded = gradeAnswer(q, text);
    setAnswers((prev) => [...prev.filter((a) => a.q.id !== q.id), { q, text, graded, seconds: Math.round((Date.now() - startedAtRef.current) / 1000) }]);
    if (idxRef.current + 1 >= questions.length) {
      answerRef.current = text;
      setTimeout(() => finishRef.current(false), 50);
    } else {
      askQuestion(questions, idxRef.current + 1);
    }
  }, [askQuestion, questions, startListening, startRecording, stopListening, stopRecording]);

  // Answer clock (starts once the AI finished speaking). Informational only.
  useEffect(() => {
    if (stage !== "room" || speaking) return;
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [stage, speaking, idx]);

  // Live microphone level so the candidate can see they are being heard.
  useEffect(() => {
    if (stage !== "room") return;
    const stream = streamRef.current;
    if (!stream || !stream.getAudioTracks().length) return;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    src.connect(an);
    const buf = new Uint8Array(an.fftSize);
    const t = setInterval(() => {
      an.getByteTimeDomainData(buf);
      let peak = 0;
      for (const b of buf) peak = Math.max(peak, Math.abs(b - 128));
      setLevel(Math.min(1, peak / 50));
    }, 120);
    return () => {
      clearInterval(t);
      src.disconnect();
      ctx.close().catch(() => {});
    };
  }, [stage]);

  useEffect(() => () => releaseMedia(), [releaseMedia]);

  const start = async (reuse?: Question[]) => {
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
    const qs = reuse && reuse.length ? reuse : buildInterview(cid, count, { mode, difficulty, topics });
    // Browsers without live speech-to-text (Firefox, Brave...) use Whisper: start the download now.
    if (!recognizerCtor()) loadWhisper().catch(() => {});
    loadJudge().catch(() => {}); // AI judge model downloads in the background during the interview
    if (!qs.length) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      setError("No questions match these options - pick more topics or another difficulty.");
      return;
    }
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

  const testVoice = () => {
    const was = voiceRef.current;
    voiceRef.current = true;
    speak(`Hello ${profile.name.split(" ")[0]}. This is how your AI interviewer sounds. Question one. Can you explain how the React useEffect hook works?`);
    voiceRef.current = was;
  };

  const testMic = () => {
    const Ctor = recognizerCtor();
    if (!Ctor) return;
    if (testRecRef.current) {
      testRecRef.current.stop();
      return;
    }
    const r = new Ctor();
    r.lang = lang;
    r.continuous = true;
    r.interimResults = true;
    let finalText = "";
    r.onresult = (e) => {
      let interimText = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const x = e.results[i]!;
        if (x.isFinal) finalText += `${x[0].transcript} `;
        else interimText += x[0].transcript;
      }
      setMicTest({ on: true, text: `${finalText}${interimText}`.trim() });
    };
    r.onerror = (e) =>
      setMicTest((m) => ({
        ...m,
        err:
          e.error === "not-allowed" || e.error === "service-not-allowed"
            ? "Microphone permission is blocked - allow it in the browser address bar."
            : e.error === "no-speech"
              ? "No speech heard - speak a little louder or closer to the mic."
              : e.error === "network"
                ? "Speech-to-text needs internet."
                : `Speech error: ${e.error}`,
      }));
    r.onend = () => {
      testRecRef.current = null;
      setMicTest((m) => ({ ...m, on: false }));
    };
    testRecRef.current = r;
    setMicTest({ on: true, text: "" });
    try {
      r.start();
    } catch {
      testRecRef.current = null;
      setMicTest({ on: false, text: "", err: "Could not start the microphone." });
      return;
    }
    setTimeout(() => testRecRef.current?.stop(), 10000);
  };

  const practiceWeak = () => {
    const weak = Array.from(
      new Set(answers.filter((a) => a.graded.score < 6 && !["intro", "resume", "behavioral"].includes(a.q.topic)).map((a) => a.q.topic as Topic)),
    );
    setMode("technical");
    setTopics(weak);
    setStage("setup");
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
            <div className="label-caps mb-2">Interview type</div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["mixed", "Mixed (resume + technical + HR)"],
                  ["technical", "Technical only"],
                  ["resume", "Resume & projects"],
                  ["hr", "HR & behavioral"],
                ] as const
              ).map(([m, label]) => (
                <Chip key={m} on={mode === m} onClick={() => setMode(m)}>
                  {label}
                </Chip>
              ))}
            </div>
          </div>

          <div>
            <div className="label-caps mb-2">Difficulty</div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["auto", `Auto (${profile.years})`],
                  ["easy", "Easy"],
                  ["medium", "Medium"],
                  ["hard", "Hard"],
                ] as const
              ).map(([d, label]) => (
                <Chip key={d} on={difficulty === d} onClick={() => setDifficulty(d)}>
                  {label}
                </Chip>
              ))}
            </div>
          </div>

          <div>
            <div className="label-caps mb-2">Number of questions</div>
            <div className="flex flex-wrap items-center gap-2">
              {[3, 5, 8, 10, 15, 20, 25, 30].map((n) => (
                <Chip key={n} on={count === n} onClick={() => setCount(n)}>
                  {n}
                </Chip>
              ))}
              <label className="ml-1 flex items-center gap-2 text-xs text-zinc-400">
                custom
                <input
                  type="number"
                  min={1}
                  max={40}
                  value={count}
                  onChange={(e) => setCount(Math.max(1, Math.min(40, Math.round(Number(e.target.value)) || 1)))}
                  className="field w-20 py-1"
                />
              </label>
            </div>
          </div>

          <div>
            <div className="label-caps mb-2">Time per answer (a guide only - you move on when you click Answer done)</div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  [-1, "Suggested"],
                  [0, "No limit"],
                  [60, "1 min"],
                  [120, "2 min"],
                  [180, "3 min"],
                  [300, "5 min"],
                ] as const
              ).map(([s, label]) => (
                <Chip key={s} on={timeLimit === s} onClick={() => setTimeLimit(s)}>
                  {label}
                </Chip>
              ))}
            </div>
          </div>

          {mode !== "hr" && (
            <div>
              <div className="label-caps mb-2">Focus topics {topics.length ? `(${topics.length} picked)` : "(all)"}</div>
              <div className="flex flex-wrap gap-2">
                <Chip on={!topics.length} onClick={() => setTopics([])}>
                  All topics
                </Chip>
                {topicsFor(cid).map((t) => (
                  <Chip key={t} on={topics.includes(t)} onClick={() => setTopics((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t]))}>
                    {TOPIC_LABELS[t] ?? t}
                  </Chip>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <div className="label-caps">AI voice</div>
              <div className="flex flex-wrap gap-2">
                <Chip on={voiceOn} onClick={() => setVoiceOn(true)}>
                  Voice on
                </Chip>
                <Chip on={!voiceOn} onClick={() => setVoiceOn(false)}>
                  Text only
                </Chip>
              </div>
              {voiceOn && (
                <>
                  <select value={voiceName} onChange={(e) => setVoiceName(e.target.value)} className="field w-full py-1.5 text-sm">
                    <option value="">Best available voice{voiceList[0] ? ` (${voiceList[0].name})` : ""}</option>
                    {voiceList.map((v) => (
                      <option key={v.name} value={v.name}>
                        {v.name} · {v.lang}
                      </option>
                    ))}
                  </select>
                  <div className="flex flex-wrap items-center gap-2">
                    {(
                      [
                        [0.8, "Slow"],
                        [0.95, "Normal"],
                        [1.1, "Fast"],
                      ] as const
                    ).map(([r, label]) => (
                      <Chip key={r} on={rate === r} onClick={() => setRate(r)}>
                        {label}
                      </Chip>
                    ))}
                    <button type="button" className="btn-ghost py-1 text-xs" onClick={testVoice}>
                      🔊 Test voice
                    </button>
                  </div>
                </>
              )}
            </div>
            <div className="space-y-2">
              <div className="label-caps">Your answers (speech-to-text)</div>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["en-IN", "English (India)"],
                    ["en-US", "English (US)"],
                    ["en-GB", "English (UK)"],
                  ] as const
                ).map(([l, label]) => (
                  <Chip key={l} on={lang === l} onClick={() => setLang(l)}>
                    {label}
                  </Chip>
                ))}
              </div>
              {micSupported && (
                <div className="space-y-1">
                  <button type="button" className="btn-ghost py-1 text-xs" onClick={testMic}>
                    {micTest.on ? "■ Stop mic test" : "🎙 Test microphone"}
                  </button>
                  {(micTest.on || micTest.text || micTest.err) && (
                    <div className="rounded-lg border border-zinc-800 bg-zinc-950/60 p-2 text-xs">
                      {micTest.text ? (
                        <span className="text-emerald-300">Heard: “{micTest.text}”</span>
                      ) : micTest.on ? (
                        <span className="text-zinc-400">Listening… say a sentence.</span>
                      ) : null}
                      {micTest.err && <div className="text-amber-300">{micTest.err}</div>}
                    </div>
                  )}
                </div>
              )}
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

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
            <span>
              {asked > 0
                ? `${asked} questions already asked to ${profile.name.split(" ")[0]} - this interview uses new, different questions first.`
                : "Questions are picked at random; every finished interview is remembered so the next one asks different questions."}
            </span>
            {asked > 0 && (
              <button
                type="button"
                className="btn-ghost px-2 py-1 text-xs"
                onClick={() => {
                  resetAsked(cid);
                  setAsked(0);
                }}
              >
                Reset question memory
              </button>
            )}
          </div>
          <button type="button" onClick={() => start()} className={`btn w-full py-3 text-base ${accent === "teal" ? "bg-teal-500 text-zinc-950 hover:bg-teal-400" : "bg-indigo-500 text-white hover:bg-indigo-400"}`}>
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
          <div className="ml-auto flex flex-wrap gap-2 print:hidden">
            <button type="button" className="btn-ghost" onClick={() => window.print()}>
              Print / save PDF
            </button>
            <button type="button" className="btn-ghost" onClick={() => start(questions)}>
              Retry same questions
            </button>
            <button type="button" className="btn-ghost" onClick={practiceWeak}>
              Practice weak topics
            </button>
            <button type="button" className="btn bg-zinc-100 text-zinc-900 hover:bg-white" onClick={() => setStage("setup")}>
              New interview (new questions)
            </button>
          </div>
        </div>

        {judging && (
          <div className="card flex items-center gap-3 border-indigo-500/30 p-4 text-sm text-indigo-200">
            <span className="live-dot" /> AI judge is checking the meaning of every answer on this device… (first time downloads a ~23 MB model)
          </div>
        )}
        {judgeNote && <div className="card border-amber-500/30 p-4 text-sm text-amber-200">{judgeNote}</div>}

        <div className={`card p-5 ${summary.percent >= 60 ? "border-emerald-500/30" : "border-red-500/30"}`}>
          <div className={`label-caps mb-2 ${summary.percent >= 60 ? "text-emerald-300" : "text-red-300"}`}>
            {summary.verdict === "FLAGGED" ? "Why the result is flagged" : summary.percent >= 60 ? "Why you passed" : "Why you failed"}
          </div>
          <ul className="space-y-1 text-sm text-zinc-300">
            <li>
              Your average is <b className="num">{summary.percent}%</b> across {questions.length} question{questions.length === 1 ? "" : "s"}; the pass mark is 60% (80% = strong pass).
            </li>
            {questions.length - answers.filter((a) => a.text.trim()).length > 0 && (
              <li>{questions.length - answers.filter((a) => a.text.trim()).length} question(s) had no answer recorded, and each of those counts as 0/10.</li>
            )}
            {summary.verdict === "FLAGGED" && <li>There were {warnings.length} integrity warnings (limit {MAX_WARNINGS}), so the result is flagged whatever the score.</li>}
            {answers.filter((a) => a.graded.score < 6).length > 0 && (
              <li>
                Weakest answers:{" "}
                {[...answers]
                  .filter((a) => a.graded.score < 6)
                  .sort((x, y) => x.graded.score - y.graded.score)
                  .slice(0, 4)
                  .map((a) => `Q${questions.findIndex((x) => x.id === a.q.id) + 1} (${a.graded.score}/10)`)
                  .join(", ")}
                . Each question below says exactly why it got that score and what the correct answer covers.
              </li>
            )}
            <li className="text-zinc-500">
              How it is judged: key points covered (keywords) plus an on-device AI model that compares the meaning of your answer with the correct answer, so your own wording still counts.
            </li>
          </ul>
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
              {g?.reason && (
                <div className="rounded-lg border border-zinc-800 p-3 text-sm text-zinc-300">
                  <div className="label-caps mb-1">
                    Why this score{g.judge === "ai" ? " · AI judge" : " · keyword check"}
                    {typeof g.similarity === "number" && ` · meaning match ${g.similarity}%`}
                  </div>
                  {g.reason}
                </div>
              )}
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
              <details className="text-sm" open={score < 7}>
                <summary className="cursor-pointer text-zinc-400 hover:text-zinc-200">Correct / model answer</summary>
                <p className="mt-2 text-zinc-300">{qq.model}</p>
                {qq.topic !== "intro" && qq.topic !== "behavioral" && qq.topic !== "resume" && (
                  <a
                    className="link mt-2 inline-block text-xs print:hidden"
                    href={`https://www.google.com/search?q=${encodeURIComponent(qq.text)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Check this answer on Google ↗
                  </a>
                )}
              </details>
            </div>
          );
        })}
      </div>
    );
  }

  // ---------------------------------------------------------------- room ---
  const limit = timeLimit === -1 ? (q?.seconds ?? 120) : timeLimit;
  const remaining = limit ? limit - elapsed : elapsed;
  const overTime = limit > 0 && elapsed >= limit;
  const lowTime = limit > 0 && remaining <= 20;
  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-y-auto overscroll-contain bg-zinc-950 p-3 select-none sm:p-4 lg:overflow-hidden">
      <div className="mb-3 flex flex-wrap items-center gap-2 sm:gap-3">
        <span className="w-full text-sm font-semibold text-zinc-100 sm:w-auto">AI Interview · {profile.name}</span>
        <span className="pill bg-zinc-800 text-zinc-300 ring-zinc-700">
          Question {idx + 1} / {questions.length}
        </span>
        <span className={`pill num ${lowTime ? "bg-red-500/15 text-red-300 ring-red-500/30" : "bg-zinc-800 text-zinc-300 ring-zinc-700"}`}>⏱ {overTime ? `time up +${fmt(elapsed - limit)}` : fmt(remaining)}</span>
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

      <div className="grid gap-3 sm:gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-2">
        {/* AI side */}
        <div className="card flex flex-col p-4 sm:p-5 lg:min-h-0">
          <div className="flex flex-1 flex-col items-center justify-center gap-3 py-2 sm:gap-4">
            <AiAvatar speaking={speaking} accent={accent} />
            <div className="text-xs text-zinc-500">{speaking ? "AI interviewer is speaking…" : listening ? "Listening to your answer…" : "Your turn - answer below"}</div>
            {speaking && (
              <button type="button" className="btn-ghost py-1 text-xs" onClick={stopSpeaking}>
                ⏭ Stop voice &amp; answer now
              </button>
            )}
          </div>
          <div className={`rounded-xl border p-4 ${accent === "teal" ? "border-teal-500/30 bg-teal-500/5" : "border-indigo-500/30 bg-indigo-500/5"}`}>
            <div className="label-caps mb-1">
              Question {idx + 1} · {q?.topic}
            </div>
            <div className="text-base leading-snug text-zinc-100 sm:text-lg">{q?.text}</div>
          </div>
          <button type="button" className="btn-ghost mt-3 self-start py-1 text-xs" onClick={() => q && speak(`${q.text}`, () => setTimeout(startListening, 300))} disabled={!voiceOn}>
            🔊 Repeat question
          </button>
        </div>

        {/* Candidate side */}
        <div className="card flex flex-col p-4 sm:p-5 lg:min-h-0">
          <div className="relative overflow-hidden rounded-xl bg-black">
            <video ref={videoRef} muted playsInline autoPlay className="aspect-video max-h-[34vh] w-full -scale-x-100 object-cover lg:max-h-none" />
            <span className="pill absolute left-3 top-3 bg-red-600/90 text-white ring-red-400/40">
              <span className="live-dot h-1.5 w-1.5 rounded-full bg-white" /> REC · {profile.name.split(" ")[0]}
            </span>
            {listening && (
              <span className="pill absolute right-3 top-3 bg-emerald-600/90 text-white ring-emerald-400/40">
                🎙 mic on
                <span className="ml-1 inline-block h-1.5 w-12 overflow-hidden rounded-full bg-emerald-950">
                  <span className="block h-full bg-white transition-[width] duration-100" style={{ width: `${Math.round(level * 100)}%` }} />
                </span>
              </span>
            )}
          </div>
          <div className="mt-3 flex flex-1 flex-col lg:min-h-0">
            <div className="label-caps mb-1">Your answer - speak (transcribed live) or type, then click Answer done</div>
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
            {interim && <div className="mt-1 text-sm italic text-zinc-400">… {interim}</div>}
            {overTime && <div className="mt-1 text-xs text-amber-300">Suggested time is over - wrap up and click Answer done when you are ready.</div>}
            {confirmSkip && (
              <div className="mt-1 text-xs text-amber-300">No answer captured yet. Speak or type your answer - or click Answer done again to skip this question (scores 0).</div>
            )}
            {transcribing && (
              <div className="mt-1 text-xs text-sky-300">Transcribing your spoken answer on this device… (first time downloads the free speech model, ~1 minute)</div>
            )}
            {!micSupported && !transcribing && (
              <div className="mt-1 text-xs text-zinc-500">This browser has no live captions - just speak; your answer is recorded and turned into text when you click Answer done.</div>
            )}
            {listening && level > 0.25 && !interim && !answer && elapsed > 4 && (
              <div className="mt-1 text-xs text-zinc-500">The mic hears you - keep talking. If no text appears, your recording is transcribed when you click Answer done.</div>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {micSupported && (
                <button type="button" className="btn-ghost" onClick={() => (listening ? stopListening() : startListening())} disabled={speaking}>
                  {listening ? "Pause mic" : "Resume mic"}
                </button>
              )}
              <button
                type="button"
                className="btn-ghost"
                disabled={speaking || !answer}
                onClick={() => {
                  setAnswer("");
                  answerRef.current = "";
                }}
              >
                Clear
              </button>
              <span className="text-xs text-zinc-500 num">{answer.trim() ? answer.trim().split(/\s+/).length : 0} words</span>
              <button
                type="button"
                onClick={() => void submitAnswer()}
                disabled={speaking || transcribing}
                className={`btn w-full justify-center sm:ml-auto sm:w-auto ${accent === "teal" ? "bg-teal-500 text-zinc-950 hover:bg-teal-400" : "bg-indigo-500 text-white hover:bg-indigo-400"}`}
              >
                {transcribing ? "Transcribing…" : confirmSkip ? "Skip this question →" : idx + 1 >= questions.length ? "Answer done · finish interview" : "Answer done · next question →"}
              </button>
            </div>
          </div>
        </div>
      </div>

      {toast && (
        <div className="pointer-events-none fixed inset-x-3 top-16 z-[60] mx-auto w-fit max-w-xl rounded-xl border border-red-500/50 bg-red-950/95 px-5 py-3 text-sm font-medium text-red-100 shadow-2xl">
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

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg border px-3 py-1.5 text-sm transition-colors ${
        on ? "border-zinc-100 bg-zinc-100 text-zinc-900" : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600"
      }`}
    >
      {children}
    </button>
  );
}

function AiAvatar({ speaking, accent }: { speaking: boolean; accent: "teal" | "indigo" }) {
  const ring = accent === "teal" ? "from-teal-400 to-cyan-600" : "from-indigo-400 to-violet-600";
  return (
    <div className="relative">
      <div className={`absolute inset-0 rounded-full bg-gradient-to-br ${ring} blur-2xl transition-opacity duration-300 ${speaking ? "opacity-60" : "opacity-20"}`} />
      <div className={`relative flex h-24 w-24 items-center justify-center rounded-full bg-gradient-to-br sm:h-32 sm:w-32 lg:h-40 lg:w-40 ${ring} p-1`}>
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 rounded-full bg-zinc-950 sm:gap-4">
          <div className="flex gap-4 sm:gap-7">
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
