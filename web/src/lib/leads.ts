import fs from "node:fs/promises";

import { parseCsv } from "./csv";
import { PATHS } from "./paths";
import type { DataSource, Lead, LeadsPayload, LeadsStats } from "./types";

/* ------------------------------------------------------------------ helpers */

function str(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const out = String(value).trim();
  return out === "" ? null : out;
}

function bool(value: unknown): boolean | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "boolean") return value;
  const out = String(value).trim().toLowerCase();
  if (["1", "yes", "true", "y"].includes(out)) return true;
  if (["0", "no", "false", "n"].includes(out)) return false;
  return null;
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

function emptyLead(): Lead {
  return {
    leadKey: null,
    kind: null,
    name: null,
    businessType: null,
    city: null,
    country: null,
    address: null,
    email: null,
    phone: null,
    website: null,
    hasWebsite: null,
    source: null,
    sourceUrl: null,
    why: null,
    emailSubject: null,
    emailBody: null,
    status: "found",
    foundAt: null,
  };
}

/* ------------------------------------------------------------------- sqlite */

async function loadFromSqlite(): Promise<Lead[] | null> {
  try {
    await fs.access(PATHS.leadsDb);
  } catch {
    return null;
  }

  try {
    const { DatabaseSync } = await import("node:sqlite");
    const db = new DatabaseSync(PATHS.leadsDb, { readOnly: true });
    try {
      const table = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'leads'")
        .get();
      if (!table) return null;

      const raw = db
        .prepare(
          `SELECT lead_key, kind, name, business_type, city, country, address, email, phone,
                  website, has_website, source, source_url, why, email_subject, email_body,
                  status, found_at
             FROM leads`,
        )
        .all() as Record<string, unknown>[];

      return raw.map((row) => ({
        ...emptyLead(),
        leadKey: str(row.lead_key),
        kind: str(row.kind),
        name: str(row.name),
        businessType: str(row.business_type),
        city: str(row.city),
        country: str(row.country),
        address: str(row.address),
        email: str(row.email),
        phone: str(row.phone),
        website: str(row.website),
        hasWebsite: bool(row.has_website),
        source: str(row.source),
        sourceUrl: str(row.source_url),
        why: str(row.why),
        emailSubject: str(row.email_subject),
        emailBody: str(row.email_body),
        status: str(row.status) ?? "found",
        foundAt: toIsoUtc(row.found_at),
      }));
    } finally {
      db.close();
    }
  } catch {
    // Missing node:sqlite, a locked/corrupt file, or a schema change: fall back.
    return null;
  }
}

/* ---------------------------------------------------------------------- csv */

const CSV_HEADERS = {
  kind: "Kind",
  name: "Name",
  businessType: "Business Type",
  city: "City",
  country: "Country",
  address: "Address",
  email: "Email",
  phone: "Phone",
  website: "Website",
  hasWebsite: "Has Website",
  source: "Source",
  sourceUrl: "Source Url",
  why: "Why",
  emailSubject: "Email Subject",
  emailBody: "Email Body",
  status: "Status",
  foundAt: "Found At",
} as const;

async function loadFromCsv(): Promise<Lead[] | null> {
  let text: string;
  try {
    text = await fs.readFile(PATHS.leadsCsv, "utf8");
  } catch {
    return null;
  }

  const table = parseCsv(text);
  const header = table[0];
  if (!header || table.length < 2) return null;

  const index = new Map<string, number>();
  header.forEach((name, i) => index.set(name.trim(), i));
  const cell = (row: string[], name: string): string | null => {
    const i = index.get(name);
    return i === undefined ? null : str(row[i]);
  };

  return table.slice(1).map((row) => ({
    ...emptyLead(),
    kind: cell(row, CSV_HEADERS.kind),
    name: cell(row, CSV_HEADERS.name),
    businessType: cell(row, CSV_HEADERS.businessType),
    city: cell(row, CSV_HEADERS.city),
    country: cell(row, CSV_HEADERS.country),
    address: cell(row, CSV_HEADERS.address),
    email: cell(row, CSV_HEADERS.email),
    phone: cell(row, CSV_HEADERS.phone),
    website: cell(row, CSV_HEADERS.website),
    hasWebsite: bool(cell(row, CSV_HEADERS.hasWebsite)),
    source: cell(row, CSV_HEADERS.source),
    sourceUrl: cell(row, CSV_HEADERS.sourceUrl),
    why: cell(row, CSV_HEADERS.why),
    emailSubject: cell(row, CSV_HEADERS.emailSubject),
    emailBody: cell(row, CSV_HEADERS.emailBody),
    status: cell(row, CSV_HEADERS.status) ?? "found",
    foundAt: toIsoUtc(cell(row, CSV_HEADERS.foundAt)),
  }));
}

/* -------------------------------------------------------------------- stats */

export function computeLeadsStats(rows: Lead[]): LeadsStats {
  const byStatus: Record<string, number> = {};
  const byCountry: Record<string, number> = {};
  const byKind: Record<string, number> = {};

  for (const row of rows) {
    const status = row.status || "found";
    byStatus[status] = (byStatus[status] ?? 0) + 1;
    const country = row.country || "Unknown";
    byCountry[country] = (byCountry[country] ?? 0) + 1;
    const kind = row.kind || "unknown";
    byKind[kind] = (byKind[kind] ?? 0) + 1;
  }

  return { total: rows.length, byStatus, byCountry, byKind };
}

function foundTime(row: Lead): number {
  if (!row.foundAt) return 0;
  const t = new Date(row.foundAt).getTime();
  return Number.isNaN(t) ? 0 : t;
}

/* --------------------------------------------------------------------- load */

export async function loadLeads(): Promise<LeadsPayload> {
  let rows: Lead[] | null = null;
  let source: DataSource = "none";

  rows = await loadFromSqlite();
  if (rows) {
    source = "sqlite";
  } else {
    rows = await loadFromCsv();
    if (rows) source = "csv";
  }

  const list = rows ?? [];
  // Newest first; businesses before gigs when the timestamps tie.
  list.sort((a, b) => foundTime(b) - foundTime(a));

  return {
    rows: list,
    stats: computeLeadsStats(list),
    source,
    error: null,
  };
}
