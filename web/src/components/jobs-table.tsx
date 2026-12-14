"use client";

import { useMemo, useState } from "react";
import { EmptyState, ErrorNote, SkeletonRows } from "@/components/ui";
import type { JobRow, JobsPayload } from "@/lib/types";

function esc(value: string | null): string {
  const s = value ?? "";
  return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

function toCsv(rows: JobRow[]): string {
  const headers = ["Company", "Title", "Location", "Source", "Posted", "Apply URL", "Geo"];
  const lines = [headers.join(",")];
  for (const r of rows) {
    lines.push(
      [r.company, r.title, r.location, r.source, r.postedAt, r.applyUrl, r.geo]
        .map((v) => esc(v))
        .join(","),
    );
  }
  return lines.join("\n");
}

function postedLabel(value: string | null): string {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString();
}

export function JobsTable({
  payload,
  loading,
  error,
}: {
  payload: JobsPayload | null;
  loading: boolean;
  error: string | null;
}) {
  const rows = useMemo(() => payload?.rows ?? [], [payload]);
  const [source, setSource] = useState("all");
  const [geo, setGeo] = useState("all");
  const [query, setQuery] = useState("");

  const sources = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) if (r.source) set.add(r.source);
    return Array.from(set).sort();
  }, [rows]);

  const geos = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) if (r.geo) set.add(r.geo);
    return Array.from(set).sort();
  }, [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (source !== "all" && r.source !== source) return false;
      if (geo !== "all" && r.geo !== geo) return false;
      if (!q) return true;
      const hay = [r.company, r.title, r.location, r.source].filter(Boolean).join(" ").toLowerCase();
      return hay.includes(q);
    });
  }, [rows, source, geo, query]);

  function downloadCsv() {
    const blob = new Blob([toCsv(filtered)], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "daily-jobs.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading) {
    return (
      <div className="card overflow-hidden">
        <SkeletonRows rows={8} cols={6} />
      </div>
    );
  }
  if (error) {
    return <ErrorNote title="Could not load jobs" body={error} />;
  }

  const stats = payload?.stats ?? { total: 0, bySource: {}, byGeo: {} };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="pill bg-zinc-800/60 text-zinc-300 ring-zinc-700/60">{stats.total} jobs</span>
        {Object.entries(stats.byGeo).map(([k, v]) => (
          <span key={k} className="pill bg-zinc-800/60 text-zinc-300 ring-zinc-700/60">
            {k}: {v}
          </span>
        ))}
        {Object.entries(stats.bySource)
          .slice(0, 8)
          .map(([k, v]) => (
            <span key={k} className="pill bg-zinc-800/60 text-zinc-300 ring-zinc-700/60">
              {k}: {v}
            </span>
          ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={source}
          onChange={(e) => setSource(e.target.value)}
          className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-sm text-zinc-200"
        >
          <option value="all">All sources</option>
          {sources.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={geo}
          onChange={(e) => setGeo(e.target.value)}
          className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-sm text-zinc-200"
        >
          <option value="all">All locations</option>
          {geos.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search company, title, location…"
          className="min-w-[220px] flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-sm text-zinc-200 placeholder:text-zinc-600"
        />
        <button
          type="button"
          onClick={downloadCsv}
          className="rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-sm font-medium text-indigo-200 hover:bg-indigo-500/20"
        >
          Export CSV
        </button>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-800 text-xs text-zinc-500">
              <tr>
                <th className="px-4 py-2 font-medium">Company</th>
                <th className="px-4 py-2 font-medium">Title</th>
                <th className="px-4 py-2 font-medium">Location</th>
                <th className="px-4 py-2 font-medium">Source</th>
                <th className="px-4 py-2 font-medium">Posted</th>
                <th className="px-4 py-2 font-medium">Apply</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6}>
                    <EmptyState
                      title="No jobs yet"
                      body="Run `python -m jobbot.cli discover` to fetch fresh India and remote jobs with apply links."
                    />
                  </td>
                </tr>
              ) : (
                filtered.map((r, idx) => (
                  <tr key={`${r.company ?? "job"}-${idx}`} className="border-b border-zinc-900 align-top">
                    <td className="px-4 py-2">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-zinc-100">{r.company ?? "—"}</span>
                        {r.companyIsAi ? (
                          <span className="pill bg-indigo-500/15 text-indigo-200 ring-indigo-500/30">AI</span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-2">
                      <span className="block max-w-[280px] truncate" title={r.title ?? ""}>
                        {r.title ?? "—"}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-zinc-400">{r.location ?? "—"}</td>
                    <td className="px-4 py-2">
                      <span className="pill bg-zinc-800/60 text-zinc-300 ring-zinc-700/60">{r.source ?? "—"}</span>
                    </td>
                    <td className="px-4 py-2 text-zinc-400">{postedLabel(r.postedAt)}</td>
                    <td className="px-4 py-2">
                      {r.applyUrl ? (
                        <a
                          href={r.applyUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-2 py-1 text-xs font-medium text-indigo-200 hover:bg-indigo-500/20"
                        >
                          Apply ↗
                        </a>
                      ) : (
                        <span className="text-zinc-600">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-xs text-zinc-600">
        Fresh real jobs discovered each run. Click Apply to open the posting. Refreshes every discovery cycle.
      </p>
    </div>
  );
}
