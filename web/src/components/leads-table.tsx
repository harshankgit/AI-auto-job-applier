"use client";

import { useMemo, useState } from "react";

import { EmptyState, ErrorNote, SkeletonRows } from "@/components/ui";
import type { Lead, LeadsPayload } from "@/lib/types";

type KindFilter = "all" | "business" | "gig";
type CountryFilter = "all" | string;

function statusTone(status: string): string {
  const s = status.toLowerCase();
  if (s === "sent") return "bg-indigo-500/15 text-indigo-200 ring-indigo-500/30";
  if (s === "replied") return "bg-emerald-500/15 text-emerald-200 ring-emerald-500/30";
  if (s === "drafted") return "bg-amber-500/15 text-amber-200 ring-amber-500/30";
  return "bg-zinc-800/60 text-zinc-300 ring-zinc-700/60";
}

function toCsv(rows: Lead[]): string {
  const headers = [
    "Kind",
    "Name",
    "Business Type",
    "City",
    "Country",
    "Has Website",
    "Email",
    "Phone",
    "Source Url",
    "Why",
    "Email Subject",
    "Email Body",
    "Status",
    "Found At",
  ];
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
  };
  const lines = [headers.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.kind,
        r.name,
        r.businessType,
        r.city,
        r.country,
        r.hasWebsite === null ? "" : r.hasWebsite ? "yes" : "no",
        r.email,
        r.phone,
        r.sourceUrl,
        r.why,
        r.emailSubject,
        r.emailBody,
        r.status,
        r.foundAt,
      ]
        .map(esc)
        .join(","),
    );
  }
  return lines.join("\n");
}

export function LeadsTable({
  payload,
  loading,
  error,
}: {
  payload: LeadsPayload | null;
  loading: boolean;
  error: string | null;
}) {
  const [kind, setKind] = useState<KindFilter>("all");
  const [country, setCountry] = useState<CountryFilter>("all");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const rows = useMemo(() => payload?.rows ?? [], [payload]);

  const countries = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) if (r.country) set.add(r.country);
    return Array.from(set).sort();
  }, [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (kind !== "all" && (r.kind ?? "") !== kind) return false;
      if (country !== "all" && (r.country ?? "") !== country) return false;
      if (q) {
        const hay = [r.name, r.businessType, r.city, r.country, r.why, r.email]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, kind, country, query]);

  const downloadCsv = () => {
    const blob = new Blob([toCsv(filtered)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "ai-bda-leads.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="card overflow-hidden">
        <SkeletonRows rows={6} cols={6} />
      </div>
    );
  }

  if (error) {
    return <ErrorNote title="Could not load leads" body={error} />;
  }

  const stats = payload?.stats;

  return (
    <div className="space-y-4">
      {stats ? (
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
          <span className="pill bg-zinc-800/60 text-zinc-300 ring-zinc-700/60">
            {stats.total} leads
          </span>
          {Object.entries(stats.byKind).map(([k, n]) => (
            <span key={k} className="pill bg-zinc-800/60 text-zinc-300 ring-zinc-700/60">
              {k}: {n}
            </span>
          ))}
          {Object.entries(stats.byCountry).map(([c, n]) => (
            <span key={c} className="pill bg-zinc-800/60 text-zinc-300 ring-zinc-700/60">
              {c}: {n}
            </span>
          ))}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={kind}
          onChange={(e) => setKind(e.target.value as KindFilter)}
          className="rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-sm text-zinc-200"
        >
          <option value="all">All kinds</option>
          <option value="business">Local businesses</option>
          <option value="gig">Freelance gigs</option>
        </select>
        <select
          value={country}
          onChange={(e) => setCountry(e.target.value)}
          className="rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-sm text-zinc-200"
        >
          <option value="all">All countries</option>
          {countries.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search name, city, why…"
          className="min-w-[180px] flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-sm text-zinc-200 placeholder:text-zinc-600"
        />
        <button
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
                <th className="px-4 py-2 font-medium">Client</th>
                <th className="px-4 py-2 font-medium">Send to</th>
                <th className="px-4 py-2 font-medium">Type</th>
                <th className="px-4 py-2 font-medium">Location</th>
                <th className="px-4 py-2 font-medium">Why they need a site</th>
                <th className="px-4 py-2 font-medium">Email draft</th>
                <th className="px-4 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <EmptyState
                      title="No leads yet"
                      body="Run `python -m jobbot.cli bda` to find real businesses that need a website and draft outreach emails."
                    />
                  </td>
                </tr>
              ) : (
                filtered.map((r, idx) => {
                  const key = r.leadKey ?? `${r.name ?? "lead"}-${idx}`;
                  const isOpen = open === key;
                  return (
                    <tr key={key} className="border-b border-zinc-900 align-top">
                      <td className="px-4 py-2">
                        <div className="font-medium text-zinc-100">
                          {r.sourceUrl ? (
                            <a
                              href={r.sourceUrl}
                              target="_blank"
                              rel="noreferrer"
                              title={r.sourceUrl}
                              className="text-indigo-300 underline decoration-dotted underline-offset-2 hover:text-indigo-200"
                            >
                              {r.name ?? "—"}
                            </a>
                          ) : (
                            (r.name ?? "—")
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2">
                        {r.email ? (
                          <a
                            href={`mailto:${r.email}?subject=${encodeURIComponent(r.emailSubject ?? "")}&body=${encodeURIComponent(r.emailBody ?? "")}`}
                            className="text-indigo-300 underline decoration-dotted underline-offset-2 hover:text-indigo-200"
                            title="Open in your mail app with the draft pre-filled"
                          >
                            {r.email}
                          </a>
                        ) : r.phone ? (
                          <div className="text-zinc-300">
                            <span className="text-xs text-zinc-500">No public email — call/WhatsApp:</span>
                            <div>{r.phone}</div>
                          </div>
                        ) : r.sourceUrl ? (
                          <a
                            href={r.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs text-amber-300/90 underline decoration-dotted underline-offset-2 hover:text-amber-200"
                            title="No public email on record — open the listing to find their contact details"
                          >
                            No public email — open listing ↗
                          </a>
                        ) : (
                          <span className="text-xs text-zinc-600">No contact on record</span>
                        )}
                      </td>
                      <td className="px-4 py-2 text-zinc-400">
                        <span className="pill bg-zinc-800/60 text-zinc-300 ring-zinc-700/60">
                          {r.kind === "gig" ? "gig" : (r.businessType ?? "business")}
                        </span>
                      </td>
                      <td className="px-4 py-2 text-zinc-400">
                        <div>{r.city ?? "—"}</div>
                        <div className="text-xs text-zinc-600">{r.country ?? ""}</div>
                      </td>
                      <td className="px-4 py-2 text-zinc-400">
                        <span className="block max-w-[280px] truncate" title={r.why ?? ""}>
                          {r.why ?? "—"}
                        </span>
                      </td>
                      <td className="px-4 py-2">
                        {r.emailBody ? (
                          <button
                            onClick={() => setOpen(isOpen ? null : key)}
                            className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
                          >
                            {isOpen ? "Hide draft" : "View draft"}
                          </button>
                        ) : (
                          <span className="text-zinc-600">—</span>
                        )}
                        {isOpen && r.emailBody ? (
                          <div className="mt-2 max-w-[420px] rounded-lg border border-zinc-800 bg-zinc-950/60 p-3">
                            {r.emailSubject ? (
                              <div className="mb-1 text-xs font-semibold text-zinc-200">
                                Subject: {r.emailSubject}
                              </div>
                            ) : null}
                            <pre className="whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-zinc-400">
                              {r.emailBody}
                            </pre>
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-2">
                        <span className={`pill ${statusTone(r.status)}`}>{r.status}</span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-xs text-zinc-600">
        Every lead is a real business or listing found online. All emails are drafts only — review
        and send them yourself. Nothing is sent automatically.
      </p>
    </div>
  );
}
