/**
 * Interview engine: picks a fresh random question set for a candidate (built
 * only from what is on their resume) and grades spoken/typed answers against
 * the key points each question expects. Runs entirely in the browser - no API
 * keys, no server, free.
 */
import {
  BEHAVIORAL_BANK,
  LEAD_QUESTION,
  PITFALLS,
  TECH_BANK,
  type KeyPoint,
  type Question,
  type Topic,
} from "./bank";

export type InterviewCandidate = "harshank" | "divya";

type Project = { name: string; what: string; stack: string[]; features: string[] };

type Profile = {
  name: string;
  role: string;
  years: string;
  company: string;
  topics: Topic[];
  maxLevel: 1 | 2 | 3;
  projects: Project[];
  lead: boolean;
};

export const PROFILES: Record<InterviewCandidate, Profile> = {
  harshank: {
    name: "Harshank Kanungo",
    role: "Full Stack Developer",
    years: "3 years",
    company: "Ethara AI",
    topics: ["javascript", "react", "nextjs", "node", "express", "mongodb", "typescript", "redux", "rest", "auth", "performance", "css", "git", "python", "design", "realtime", "testing"],
    maxLevel: 3,
    lead: true,
    projects: [
      { name: "Dboroll", what: "a multi-vendor e-commerce platform with live auctions for a UK client", stack: ["react", "node", "express", "mongodb", "supabase"], features: ["live bidding", "highest bid tracking", "automatic winner selection", "authentication", "order tracking"] },
      { name: "the Auction Marketplace", what: "a real-time bidding marketplace with buyer and seller flows", stack: ["react", "redux", "node"], features: ["real-time bids", "buyer and seller flows", "state management"] },
      { name: "Ecosystem", what: "IndiaNic's internal project and employee management system", stack: ["react", "redux", "rest api"], features: ["role based access", "task assignment", "daily progress reports"] },
      { name: "the Car Selling Showroom", what: "a Next.js showroom app with buyer, seller and super admin roles", stack: ["next.js", "react", "vercel"], features: ["role based access", "crud", "booking"] },
      { name: "the AI benchmark tooling at Ethara AI", what: "Python evaluation tooling for AI coding-model benchmarks", stack: ["python", "pytest"], features: ["verification tests", "terminal benchmark tasks", "evaluating model output"] },
    ],
  },
  divya: {
    name: "Divya Kanungo",
    role: "MERN Stack Developer",
    years: "1.5 years",
    company: "CMARIX Infotech",
    topics: ["javascript", "react", "nextjs", "node", "express", "mongodb", "typescript", "redux", "rest", "auth", "performance", "css", "git", "forms"],
    maxLevel: 2,
    lead: false,
    projects: [
      { name: "Fikamoja", what: "a Zepto-style quick-commerce app", stack: ["react", "redux", "node", "express", "mongodb", "mongoose", "jwt", "tailwind"], features: ["cart", "jwt login with bcrypt", "customer and admin roles", "order status tracking", "debounced search", "lazy loading"] },
      { name: "Autocount ERP", what: "an ERP front end in React 19, TypeScript and Vite", stack: ["react", "typescript", "vite", "redux toolkit", "formik", "yup"], features: ["40+ redux slices", "multi-step financial forms", "route guards", "charts", "calendar", "pdf export"] },
      { name: "the Car Selling Showroom", what: "a Next.js showroom app with role based access", stack: ["next.js", "react", "vercel"], features: ["role based access", "crud", "booking"] },
      { name: "the messaging module at CMARIX", what: "React interfaces backed by REST messaging APIs and a Redux store", stack: ["react", "redux", "rest api"], features: ["shared component library", "memoization", "code splitting"] },
    ],
  },
};

// ---------------------------------------------------------------- random ---

function rand(n: number): number {
  if (n <= 1) return 0;
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0]! % n;
}

function shuffle<T>(items: T[]): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

const pick = <T,>(items: T[]): T => items[rand(items.length)]!;

const RECENT_KEY = "jobbot.interview.recent";

// Every question a candidate has been asked is remembered (per candidate), so the next
// interview only uses questions they have not seen yet. Once the bank runs out, already
// asked ones are reused.
const recentKey = (cid?: string) => (cid ? `${RECENT_KEY}.${cid}` : RECENT_KEY);

function recentIds(cid?: string): Set<string> {
  try {
    const own = JSON.parse(localStorage.getItem(recentKey(cid)) || "[]") as string[];
    const legacy = cid ? (JSON.parse(localStorage.getItem(RECENT_KEY) || "[]") as string[]) : [];
    return new Set([...own, ...legacy]);
  } catch {
    return new Set();
  }
}

export function rememberQuestions(ids: string[], cid?: string) {
  try {
    const key = recentKey(cid);
    const old = JSON.parse(localStorage.getItem(key) || "[]") as string[];
    localStorage.setItem(key, JSON.stringify([...ids, ...old.filter((id) => !ids.includes(id))].slice(0, 1000)));
  } catch {
    /* storage disabled - fine */
  }
}

export function askedCount(cid: string): number {
  return recentIds(cid).size;
}

export function resetAsked(cid: string) {
  try {
    localStorage.removeItem(recentKey(cid));
    localStorage.removeItem(RECENT_KEY);
  } catch {
    /* ignore */
  }
}

// ------------------------------------------------------- question builders ---

const kp = (label: string, terms: string): KeyPoint => ({ label, terms: terms.split("|").map((t) => t.trim()) });

function introQuestion(p: Profile): Question {
  const text = pick([
    `Let's start. Please introduce yourself and walk me through your experience as a ${p.role}.`,
    `To begin, tell me about yourself, your current work at ${p.company} and the technologies you use most.`,
    `Give me a two-minute summary of your background, your ${p.years} of experience and what you enjoy building.`,
  ]);
  return {
    id: `intro-${rand(3)}`,
    topic: "intro",
    level: 1,
    text,
    points: [
      kp("Current role / company", `${p.company.toLowerCase()}|currently|working as|current role|developer|engineer`),
      kp("Years of experience", "year|experience"),
      kp("Main tech stack", "react|node|mern|next|javascript|typescript|mongo|express|python"),
      kp("A project or achievement", `project|built|developed|${p.projects.map((x) => x.name.replace(/^the /i, "").toLowerCase()).join("|")}`),
      kp("Education", "b.tech|btech|b tech|degree|computer science|medi-caps|medicaps|university|graduat"),
    ],
    need: 4,
    model: `I'm ${p.name}, a ${p.role} with ${p.years} of experience, currently at ${p.company}. I work mainly with React, Node.js and MongoDB. Recently I built ${p.projects[0]!.name}, ${p.projects[0]!.what}. I have a B.Tech in Computer Science from Medi-Caps University.`,
    seconds: 120,
  };
}

const ANGLES: { id: string; text: (pr: Project) => string; points: (pr: Project) => KeyPoint[]; model: (pr: Project) => string }[] = [
  {
    id: "arch",
    text: (pr) => `On your resume you mention ${pr.name}, ${pr.what}. Walk me through its architecture: frontend, backend, database and how data flows between them.`,
    points: (pr) => [
      kp("Names the stack used", pr.stack.join("|")),
      kp("Explains frontend to API flow", "api|request|fetch|axios|endpoint|frontend|client"),
      kp("Explains data storage / schema", "database|schema|collection|table|model|mongo|supabase|store"),
      kp("Mentions a key feature", pr.features.join("|")),
    ],
    model: (pr) => `${pr.name} used ${pr.stack.join(", ")}. The UI calls REST endpoints, the server validates and applies business rules, and data lives in the database with clear models. Key features: ${pr.features.join(", ")}.`,
  },
  {
    id: "hard",
    text: (pr) => `What was the hardest technical problem in ${pr.name} and how did you solve it?`,
    points: (pr) => [
      kp("Describes a specific problem", "problem|issue|bug|challenge|slow|difficult"),
      kp("Explains the solution technically", `${pr.stack.join("|")}|implemented|used|added|optimi|fixed`),
      kp("Relates to a real feature", pr.features.join("|")),
      kp("Result / impact", "result|improved|faster|worked|reduced|fixed|deliver"),
    ],
    model: (pr) => `Pick one real problem from ${pr.name} (for example around ${pr.features[0]}), explain why it was hard, the exact technical fix and the measurable result.`,
  },
  {
    id: "feature",
    text: (pr) => `In ${pr.name}, how did you implement ${pr.features[0]}? Explain step by step.`,
    points: (pr) => [
      kp("Data model / state for the feature", "schema|model|state|store|field|collection|redux"),
      kp("API or event flow", "api|endpoint|route|request|socket|event|controller"),
      kp("Edge cases / validation", "valid|edge case|error|check|concurren|race|fail"),
      kp("Uses project stack", pr.stack.join("|")),
    ],
    model: (pr) => `Describe the data model, the API/route or event that drives ${pr.features[0]}, the UI state update, validation and edge cases, using ${pr.stack.slice(0, 3).join(", ")}.`,
  },
  {
    id: "improve",
    text: (pr) => `If you had to rebuild ${pr.name} today, what would you improve and why?`,
    points: () => [
      kp("Performance", "performance|cache|index|lazy|optimi|faster"),
      kp("Testing / quality", "test|typescript|type|lint|review"),
      kp("Scalability / architecture", "scal|architecture|microservice|queue|structure|modular"),
      kp("Security / reliability", "secur|auth|validation|error handling|monitor|logging"),
    ],
    model: () => "Name concrete improvements with reasons: tests and TypeScript for safety, caching/indexes and lazy loading for speed, clearer modules for scale, stronger validation, error handling and monitoring.",
  },
  {
    id: "security",
    text: (pr) => `How did you handle authentication, authorization and data security in ${pr.name}?`,
    points: () => [
      kp("Authentication method", "jwt|token|session|login|supabase auth|cookie"),
      kp("Password hashing", "bcrypt|hash|salt"),
      kp("Role based access", "role|rbac|admin|permission|middleware|guard"),
      kp("Input validation / protection", "valid|sanitiz|https|cors|rate limit|env"),
    ],
    model: () => "Login issues a token (JWT or session), passwords are hashed with bcrypt, middleware or route guards check roles before protected actions, and inputs are validated with secrets kept in environment variables.",
  },
];

function resumeQuestion(p: Profile, avoid: Set<string>): Question {
  const combos = shuffle(p.projects.flatMap((pr, i) => ANGLES.map((a) => ({ pr, i, a }))));
  const choice = combos.find(({ i, a }) => !avoid.has(`resume-${i}-${a.id}`)) ?? combos[0]!;
  const { pr, i, a } = choice;
  return {
    id: `resume-${i}-${a.id}`,
    topic: "resume",
    level: 2,
    text: a.text(pr),
    points: a.points(pr),
    need: 3,
    model: a.model(pr),
    seconds: 150,
  };
}

export type InterviewMode = "mixed" | "technical" | "resume" | "hr";
export type Difficulty = "easy" | "medium" | "hard" | "auto";
export type InterviewOptions = { mode?: InterviewMode; difficulty?: Difficulty; topics?: Topic[] };

function levelOk(level: number, p: Profile, d: Difficulty): boolean {
  if (d === "easy") return level === 1;
  if (d === "medium") return level <= 2;
  if (d === "hard") return level >= 2;
  return level <= p.maxLevel;
}

function techQuestions(p: Profile, n: number, avoid: Set<string>, d: Difficulty, topics?: Topic[]): Question[] {
  const wanted = topics && topics.length ? topics : p.topics;
  let pool = shuffle(TECH_BANK.filter((q) => wanted.includes(q.topic as Topic) && levelOk(q.level, p, d)));
  // too few questions at that level/topic mix -> relax the level, never the topics
  if (pool.length < n) pool = [...pool, ...shuffle(TECH_BANK.filter((q) => wanted.includes(q.topic as Topic) && !pool.includes(q)))];
  const fresh = pool.filter((q) => !avoid.has(q.id));
  const ordered = [...fresh, ...pool.filter((q) => avoid.has(q.id))];
  const usedTopics = new Set<string>();
  const tech: Question[] = [];
  for (const q of ordered) {
    if (tech.length >= n) break;
    if (usedTopics.has(q.topic)) continue;
    usedTopics.add(q.topic);
    tech.push(q);
  }
  for (const q of ordered) {
    if (tech.length >= n) break;
    if (!tech.includes(q)) tech.push(q);
  }
  // easier questions first, then harder
  return tech.sort((a, b) => a.level - b.level);
}

function behavioralQuestions(p: Profile, n: number, avoid: Set<string>): Question[] {
  const all = shuffle(p.lead ? [...BEHAVIORAL_BANK, LEAD_QUESTION] : BEHAVIORAL_BANK);
  return [...all.filter((q) => !avoid.has(q.id)), ...all.filter((q) => avoid.has(q.id))].slice(0, n);
}

function resumeQuestions(p: Profile, n: number, avoid: Set<string>): Question[] {
  const seen = new Set(avoid);
  const out: Question[] = [];
  const usedProjects = new Set<string>();
  for (let i = 0; i < n * 4 && out.length < n; i++) {
    const q = resumeQuestion(p, seen);
    seen.add(q.id);
    const project = q.id.split("-")[1] ?? "";
    // spread across projects before asking a second angle on the same one
    if (usedProjects.has(project) && usedProjects.size < p.projects.length) continue;
    usedProjects.add(project);
    if (!out.some((x) => x.id === q.id)) out.push(q);
  }
  return out;
}

export function buildInterview(cid: InterviewCandidate, count: number, opts: InterviewOptions = {}): Question[] {
  const p = PROFILES[cid];
  const avoid = recentIds(cid);
  const mode = opts.mode ?? "mixed";
  const d = opts.difficulty ?? "auto";
  let out: Question[];
  if (mode === "technical") {
    out = techQuestions(p, count, avoid, d, opts.topics);
  } else if (mode === "resume") {
    out = [introQuestion(p), ...resumeQuestions(p, count - 1, avoid)];
    if (out.length < count) out.push(...techQuestions(p, count - out.length, avoid, d, opts.topics));
  } else if (mode === "hr") {
    out = [introQuestion(p), ...behavioralQuestions(p, count - 1, avoid)];
  } else {
    const beh = count >= 4 ? behavioralQuestions(p, count >= 10 ? 2 : 1, avoid) : [];
    const resume = resumeQuestions(p, count >= 10 ? 2 : 1, avoid);
    const techN = Math.max(1, count - 1 - resume.length - beh.length);
    out = [introQuestion(p), ...resume, ...techQuestions(p, techN, avoid, d, opts.topics), ...beh];
  }
  return out.slice(0, count).map((q) => ({ ...q, pitfalls: [...(q.pitfalls ?? []), ...(PITFALLS[q.id] ?? [])] }));
}

export const TOPIC_LABELS: Record<string, string> = {
  javascript: "JavaScript", react: "React", nextjs: "Next.js", node: "Node.js", express: "Express", mongodb: "MongoDB",
  typescript: "TypeScript", redux: "Redux", rest: "REST APIs", auth: "Auth & security", performance: "Performance",
  css: "CSS / Tailwind", git: "Git", forms: "Forms", python: "Python", design: "System design", realtime: "Real-time", testing: "Testing",
};

export function topicsFor(cid: InterviewCandidate): Topic[] {
  return PROFILES[cid].topics.filter((t) => TECH_BANK.some((q) => q.topic === t));
}

// ---------------------------------------------------------------- grading ---

export type Graded = {
  score: number; // 0..10
  covered: string[];
  missed: string[];
  mistakes: string[];
  words: number;
  /** plain-language explanation of how the score was reached */
  reason?: string;
  /** 0..100 meaning match with the model answer (AI judge), when available */
  similarity?: number;
  judge?: "ai" | "keywords";
};

/** Optional semantic signal from the on-device AI judge (see judge.ts). */
export type SemanticInput = { overall: number; perPoint: number[] };

const FILLERS = ["um", "uh", "umm", "hmm", "like", "basically", "actually", "you know"];

function normalize(text: string): string {
  return ` ${text.toLowerCase().replace(/[^a-z0-9+#./ ]+/g, " ").replace(/\s+/g, " ").trim()} `;
}

function hasTerm(answer: string, squashed: string, term: string): boolean {
  const t = term.toLowerCase().trim();
  if (!t) return false;
  if (t.length <= 3 && /^[a-z]+$/.test(t)) return answer.includes(` ${t} `) || answer.includes(` ${t}s `);
  if (answer.includes(t)) return true;
  return squashed.includes(t.replace(/[^a-z0-9]/g, ""));
}

const STOP = new Set(
  ("a an the and or but if of to in on at by for with from as is are was were be been being it its this that these those " +
    "i you we they he she my our your their me us them so do does did done have has had can could will would should may " +
    "might must not no yes very also just than then there here when where which who whom what why how all any each " +
    "more most some such only own same too into over under about after before between through during out up down off " +
    "again once both few other because while until one two use used using like make makes made get gets got").split(" "),
);

function stems(words: string[]): Set<string> {
  const out = new Set<string>();
  for (const w of words) {
    const clean = w.replace(/[^a-z0-9+#]/g, "");
    if (clean.length < 3 || STOP.has(clean)) continue;
    out.add(clean.slice(0, 5));
  }
  return out;
}

function relevanceRatio(tokens: string[], q: Question): number {
  const reference = [q.model, ...q.points.flatMap((p) => [p.label, ...p.terms])].join(" ").toLowerCase();
  const ref = stems(reference.replace(/[^a-z0-9+# ]+/g, " ").split(/\s+/));
  if (!ref.size) return 0;
  const mine = stems(tokens);
  let hit = 0;
  for (const s of mine) if (ref.has(s)) hit += 1;
  return hit / Math.min(ref.size, 25);
}

export function gradeAnswer(q: Question, raw: string, sem?: SemanticInput | null): Graded {
  const answer = normalize(raw);
  const squashed = answer.replace(/[^a-z0-9]/g, "");
  const tokens = answer.trim().split(" ").filter(Boolean);
  const words = tokens.length;
  const covered: string[] = [];
  const missed: string[] = [];
  q.points.forEach((point, i) => {
    const byWord = point.terms.some((t) => hasTerm(answer, squashed, t));
    const byMeaning = (sem?.perPoint[i] ?? 0) >= 0.5;
    (byWord || byMeaning ? covered : missed).push(point.label);
  });
  const mistakes: string[] = [];
  const why: string[] = [];
  if (words === 0) {
    return {
      score: 0,
      covered: [],
      missed: q.points.map((x) => x.label),
      mistakes: ["No answer given."],
      words,
      reason: "0/10 because no answer was recorded or typed for this question.",
      judge: sem ? "ai" : "keywords",
    };
  }
  const need = Math.max(1, Math.min(q.need ?? Math.min(q.points.length, 4), q.points.length));
  const coverage = Math.min(1, covered.length / need) * 10;
  why.push(`covered ${covered.length} of the ${need} key points needed (${Math.round(coverage * 10) / 10}/10)`);
  let score: number;
  let similarity: number | undefined;
  if (sem) {
    similarity = Math.round(Math.max(0, sem.overall) * 100);
    const semScore = Math.max(0, Math.min(1, (sem.overall - 0.2) / 0.45)) * 10;
    why.push(`AI judge: meaning matches the correct answer ${similarity}% (${Math.round(semScore * 10) / 10}/10)`);
    score = Math.max(0.5 * coverage + 0.5 * semScore, coverage * 0.85);
    if (sem.overall < 0.15 && covered.length === 0) {
      score = Math.min(score, 1);
      mistakes.push("The answer is not about this question.");
      why.push("capped at 1 because the answer is off-topic");
    }
  } else {
    // Partial credit for relevant answers worded differently from the key points:
    // share of the model answer's content words (stemmed) that the answer uses.
    const relScore = Math.min(1, relevanceRatio(tokens, q) / 0.35) * 7;
    if (relScore > coverage) why.push(`uses the right vocabulary (${Math.round(relScore * 10) / 10}/10)`);
    score = Math.max(coverage, relScore);
  }

  const dontKnow = /\b(i don'?t know|i do not know|no idea|i have no idea|i am not sure|i'?m not sure)\b/.test(answer);
  if (dontKnow && words < 25 && covered.length === 0) {
    score = Math.min(score, 1);
    mistakes.push("Said they do not know - try to reason through what you do know.");
    why.push("capped at 1: said 'I don't know'");
  }
  if (words < 15) {
    score = Math.min(score, 3);
    mistakes.push("Answer is too short - explain with an example.");
    why.push(`capped at 3: only ${words} words (aim for 40+)`);
  } else if (words < 35 && score > 6) {
    score -= 1;
    mistakes.push("Answer is brief - add a concrete example from your projects.");
    why.push("-1: brief answer, no example");
  }
  const fillers = tokens.filter((w) => FILLERS.includes(w)).length;
  if (words >= 20 && fillers / words > 0.08) {
    score -= 1;
    mistakes.push(`Too many filler words (${fillers}) - pause instead of saying um/like/basically.`);
    why.push("-1: filler words");
  }
  for (const pit of q.pitfalls ?? []) {
    if (pit.terms.some((t) => answer.includes(t.toLowerCase()))) {
      score -= 2;
      mistakes.push(pit.note);
      why.push("-2: factual mistake");
    }
  }
  if (missed.length && score < 10) {
    mistakes.push(`Did not cover: ${missed.slice(0, 3).join("; ")}.`);
  }
  const final = Math.max(0, Math.min(10, Math.round(score * 10) / 10));
  const tail = missed.length ? ` To score higher, also explain: ${missed.slice(0, 3).join("; ")}.` : "";
  return {
    score: final,
    covered,
    missed,
    mistakes,
    words,
    similarity,
    judge: sem ? "ai" : "keywords",
    reason: `${final}/10 - ${why.join("; ")}.${tail}`,
  };
}

export type Verdict = "STRONG PASS" | "PASS" | "FAIL" | "FLAGGED";

export function verdictFor(percent: number, warnings: number, maxWarnings: number): Verdict {
  if (warnings >= maxWarnings) return "FLAGGED";
  if (percent >= 80) return "STRONG PASS";
  if (percent >= 60) return "PASS";
  return "FAIL";
}
