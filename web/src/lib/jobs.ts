import fs from "node:fs/promises";

import { PATHS } from "./paths";
import type { JobRow, JobsPayload, JobsStats } from "./types";

/* ------------------------------------------------------------------ helpers */

function str(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const out = String(value).trim();
  return out === "" ? null : out;
}

/** The bot writes naive UTC timestamps ("2026-11-19 11:51:48"). */
function toIsoUtc(value: unknown): string | null {
  const raw = str(value);
  if (!raw) return null;
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
  const normalized = hasZone ? raw.replace(" ", "T") : `${raw.replace(" ", "T")}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) {
    const fallback = new Date(raw);
    return Number.isNaN(fallback.getTime()) ? null : fallback.toISOString();
  }
  return date.toISOString();
}

function postedTime(row: JobRow): number {
  if (!row.postedAt) return 0;
  const t = new Date(row.postedAt).getTime();
  return Number.isNaN(t) ? 0 : t;
}

export function computeJobsStats(rows: JobRow[]): JobsStats {
  const bySource: Record<string, number> = {};
  const byGeo: Record<string, number> = {};
  for (const r of rows) {
    const s = r.source || "unknown";
    bySource[s] = (bySource[s] ?? 0) + 1;
    const g = r.geo || "unknown";
    byGeo[g] = (byGeo[g] ?? 0) + 1;
  }
  return { total: rows.length, bySource, byGeo };
}

export async function loadJobs(): Promise<JobsPayload> {
  try {
    const text = await fs.readFile(PATHS.dailyJobs, "utf8");
    const data = JSON.parse(text) as Record<string, unknown>;
    const rawJobs = Array.isArray(data.jobs) ? (data.jobs as Record<string, unknown>[]) : [];
    const rows: JobRow[] = rawJobs.map((j) => ({
      company: str(j.company),
      title: str(j.title),
      location: str(j.location),
      applyUrl: str(j.applyUrl),
      source: str(j.source),
      postedAt: toIsoUtc(j.postedAt),
      geo: str(j.geo),
      companyIsAi: typeof j.companyIsAi === "boolean" ? j.companyIsAi : null,
    }));
    rows.sort((a, b) => postedTime(b) - postedTime(a));
    return {
      rows,
      stats: computeJobsStats(rows),
      source: "file",
      error: null,
      updatedAt: str(data.updatedAt),
    };
  } catch (err) {
    return {
      rows: [],
      stats: computeJobsStats([]),
      source: "none",
      error: err instanceof Error ? err.message : String(err),
      updatedAt: null,
    };
  }
}
