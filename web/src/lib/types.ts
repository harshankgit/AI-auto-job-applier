export type DataSource = "sqlite" | "csv" | "file" | "none";

export const STATUS_VALUES = [
  "SUBMITTED",
  "SKIPPED",
  "CLOSED",
  "ALREADY_APPLIED",
  "LOGIN_REQUIRED",
  "ERROR",
  "FAILED_VALIDATION",
  "FAILED",
] as const;

export type KnownStatus = (typeof STATUS_VALUES)[number];

/**
 * One attempt row. The sqlite `attempts` table and the CSV report expose
 * overlapping-but-different column sets, so fields absent from whichever
 * source was used are `null` — never invented.
 */
export interface Application {
  id: number | null;
  jobKey: string | null;
  candidateId: string;
  candidateName: string | null;
  emailUsed: string | null;
  phoneUsed: string | null;
  candidateLocation: string | null;
  company: string | null;
  title: string | null;
  jobLocation: string | null;
  source: string | null;
  companyType: string | null;
  status: string;
  detail: string | null;
  score: number | null;
  resumeFile: string | null;
  resumeAttached: boolean | null;
  fieldsFilled: number | null;
  fieldsSkipped: string | null;
  linkedin: string | null;
  github: string | null;
  portfolio: string | null;
  matchReasons: string | null;
  resumeTailoredFor: string | null;
  applyUrl: string | null;
  screenshot: string | null;
  confirmationText: string | null;
  /** ISO-8601 UTC string, or null when the source had no parseable timestamp. */
  appliedAt: string | null;
}

export interface CandidateStats {
  total: number;
  submitted: number;
  failed: number;
  companies: number;
  avgScore: number | null;
  lastRunAt: string | null;
}

export interface Stats {
  total: number;
  submitted: number;
  failed: number;
  skipped: number;
  companies: number;
  avgScore: number | null;
  lastRunAt: string | null;
  byStatus: Record<string, number>;
  byCandidate: Record<string, CandidateStats>;
}

export interface ApplicationsPayload {
  rows: Application[];
  stats: Stats;
  source: DataSource;
  /** Populated when a source was present but unreadable; UI surfaces it. */
  error: string | null;
}

export type RunSource = "dashboard" | "external" | "cloud";

export interface LastRunInfo {
  candidate: string | null;
  startedAt: string | null;
  endedAt: string;
  exitCode: number | null;
  error: string | null;
}

export interface RunStatus {
  running: boolean;
  pid: number | null;
  startedAt: string | null;
  candidate: string | null;
  /** Extra context for the UI: whether the dashboard or a terminal owns it. */
  source: RunSource | null;
  /** Set once a dashboard-launched run has finished, so the UI can report it. */
  lastRun: LastRunInfo | null;
  /** Live job-scan numbers from the latest discovery round (data/scan_stats.json). */
  scan?: ScanStats | null;
}

export interface ScanCandidateStats {
  matched?: number;
  open?: number;
  applied?: number;
}

export interface ScanStats {
  scannedAt?: string;
  updatedAt?: string;
  boards?: number;
  boardsFailed?: number;
  raw?: number;
  real?: number;
  skipped?: Record<string, number>;
  appliable?: number;
  india?: number;
  remoteOpen?: number;
  candidates?: Record<string, ScanCandidateStats>;
}

export interface CandidateMeta {
  id: string;
  name: string;
  title: string;
  yearsExperience: number;
  expectedCtc: string;
  email: string | null;
  phone: string | null;
  location: string;
  defaultResume: string;
}

/* ------------------------------------------------------------------- AI BDA */

/**
 * One business-development lead discovered by the AI BDA (jobbot/bda).
 * Mirrors the `leads` table in data/bda_leads.db and data/bda_leads.csv.
 * Every field comes from a real source (OpenStreetMap / gig feed) or is null —
 * nothing is invented.
 */
export interface Lead {
  leadKey: string | null;
  /** "business" (local shop needing a site) or "gig" (freelance listing). */
  kind: string | null;
  name: string | null;
  businessType: string | null;
  city: string | null;
  country: string | null;
  address: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  hasWebsite: boolean | null;
  source: string | null;
  sourceUrl: string | null;
  why: string | null;
  emailSubject: string | null;
  emailBody: string | null;
  status: string;
  /** ISO-8601 UTC string, or null when the source had no parseable timestamp. */
  foundAt: string | null;
}

export interface LeadsStats {
  total: number;
  byStatus: Record<string, number>;
  byCountry: Record<string, number>;
  byKind: Record<string, number>;
}

export interface LeadsPayload {
  rows: Lead[];
  stats: LeadsStats;
  source: DataSource;
  /** Populated when a source was present but unreadable; UI surfaces it. */
  error: string | null;
}

export interface JobRow {
  company: string | null;
  title: string | null;
  location: string | null;
  applyUrl: string | null;
  source: string | null;
  postedAt: string | null;
  geo: string | null;
  companyIsAi: boolean | null;
}

export interface JobsStats {
  total: number;
  bySource: Record<string, number>;
  byGeo: Record<string, number>;
}

export interface JobsPayload {
  rows: JobRow[];
  stats: JobsStats;
  source: DataSource;
  error: string | null;
  updatedAt: string | null;
}
