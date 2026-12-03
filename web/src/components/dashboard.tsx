"use client";

import { useCallback, useEffect, useState } from "react";

import { CandidateCard } from "@/components/candidate-card";
import { LogPanel } from "@/components/log-panel";
import { ErrorNote, Spinner, StatCard } from "@/components/ui";
import { candidateIds, candidateMeta } from "@/lib/candidates";
import { formatUtc } from "@/lib/format";
import type { Application, ApplicationsPayload, RunStatus, ScanStats } from "@/lib/types";
import { isRemoteHost } from "@/lib/remote-fetch";

type LoadState = "loading" | "ready" | "error";

export function Dashboard() {
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [payload, setPayload] = useState<ApplicationsPayload | null>(null);
  const [status, setStatus] = useState<RunStatus | null>(null);
  const [showLog, setShowLog] = useState(false);
  const [resumePaths, setResumePaths] = useState<Record<string, string | null>>({});
  const [error, setError] = useState<string | null>(null);

  // Status is small and polled often; the applications list is large, so it is
  // refreshed less often (much less when the data travels over the Mac tunnel)
  // and never overlaps with a request that is still in flight.
  useEffect(() => {
    const remote = isRemoteHost();
    let alive = true;
    let statusBusy = false;
    let appsBusy = false;

    const loadStatus = async () => {
      if (statusBusy) return;
      statusBusy = true;
      try {
        const res = await fetch("/api/status", { cache: "no-store" });
        const data = (await res.json()) as RunStatus;
        if (alive) setStatus(data);
      } catch {
        /* transient; next poll retries */
      } finally {
        statusBusy = false;
      }
    };

    const loadApps = async () => {
      if (appsBusy) return;
      appsBusy = true;
      try {
        const res = await fetch("/api/applications", { cache: "no-store" });
        const data = (await res.json()) as ApplicationsPayload;
        if (!alive) return;
        setPayload(data);
        setLoadState("ready");
        setError(null);
      } catch (err) {
        if (!alive) return;
        setLoadState((prev) => (prev === "ready" ? prev : "error"));
        setError(err instanceof Error ? err.message : "failed to load data");
      } finally {
        appsBusy = false;
      }
    };

    void loadStatus();
    void loadApps();
    const statusTimer = setInterval(() => void loadStatus(), remote ? 4000 : 2000);
    const appsTimer = setInterval(() => void loadApps(), remote ? 60000 : 5000);
    return () => {
      alive = false;
      clearInterval(statusTimer);
      clearInterval(appsTimer);
    };
  }, []);

  const onRun = useCallback(
    async (candidate: string) => {
      if (!status || status.running) return;
      try {
        const res = await fetch("/api/apply", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ candidate, limit: 40 }),
        });
        const data = (await res.json()) as { started?: boolean; error?: string };
        if (!res.ok || !data.started) {
          setError(data.error ?? `failed to start run (HTTP ${res.status})`);
          return;
        }
        setShowLog(true);
        setStatus((prev) => (prev ? { ...prev, running: true, candidate } : null));
      } catch (err) {
        setError(err instanceof Error ? err.message : "failed to start run");
      }
    },
    [status],
  );

  const onResumeUploaded = useCallback((candidate: string, path: string) => {
    setResumePaths((prev) => ({ ...prev, [candidate]: path }));
  }, []);

  const onRunEnd = useCallback(() => {
    setStatus((prev) => (prev ? { ...prev, running: false } : null));
    // Reload applications to show new entries.
    void (async () => {
      try {
        const res = await fetch("/api/applications", { cache: "no-store" });
        const data = (await res.json()) as ApplicationsPayload;
        setPayload(data);
      } catch {
        /* silently fail; user can refresh */
      }
    })();
  }, []);

  const [stopping, setStopping] = useState(false);
  const onStop = useCallback(async () => {
    setStopping(true);
    try {
      const res = await fetch("/api/stop", { method: "POST" });
      const data = (await res.json()) as { stopped?: boolean; error?: string; status?: RunStatus };
      if (!res.ok || !data.stopped) {
        setError(data.error ?? `failed to stop (HTTP ${res.status})`);
      } else if (data.status) {
        setStatus(data.status);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "failed to stop");
    } finally {
      setStopping(false);
    }
  }, []);

  const blocked = status?.running ?? false;
  const externalRun = status?.running && status.source === "external";

  const stats = payload?.stats;
  const allRows = payload?.rows ?? [];

  return (
    <div className="space-y-6">
      {/* Header with global stats */}
      <section>
        <h1 className="mb-4 text-2xl font-bold tracking-tight text-zinc-100">Dashboard</h1>
        {loadState === "loading" ? (
          <div className="flex items-center gap-2 text-sm text-zinc-400">
            <Spinner />
            Loading applications…
          </div>
        ) : loadState === "error" ? (
          <ErrorNote title="Failed to load data" body={error} />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            <StatCard label="Total" value={String(stats?.total ?? 0)} />
            <StatCard label="Submitted" value={String(stats?.submitted ?? 0)} tone="good" />
            <StatCard label="Skipped" value={String(stats?.skipped ?? 0)} />
            <StatCard label="Failed" value={String(stats?.failed ?? 0)} tone="bad" />
            <StatCard label="Companies" value={String(stats?.companies ?? 0)} />
            <StatCard label="Avg Score" value={stats?.avgScore ? stats.avgScore.toFixed(1) : "—"} />
          </div>
        )}
      </section>

      {/* Run controls: start both candidates (continuous) / stop */}
      <section className="flex flex-wrap items-center gap-3 rounded-lg border border-zinc-800 bg-zinc-900/50 px-4 py-3">
        <div className="mr-auto text-sm text-zinc-300">
          {status?.running ? (
            <span className="text-emerald-300">
              Auto-apply is running{status.candidate ? ` (${status.candidate})` : ""} — it keeps finding and applying until you press Stop.
            </span>
          ) : (
            <span>Auto-apply is idle. Start a candidate below, or both at once.</span>
          )}
        </div>
        <button
          type="button"
          disabled={blocked || stopping}
          onClick={() => void onRun("both")}
          className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Start both (continuous)
        </button>
        <button
          type="button"
          disabled={!status?.running || stopping}
          onClick={() => void onStop()}
          className="rounded-md bg-rose-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {stopping ? "Stopping…" : "Stop"}
        </button>
      </section>

      {externalRun ? (
        <div className="rounded-lg border border-amber-900/60 bg-amber-950/30 px-4 py-3">
          <p className="text-sm font-medium text-amber-200">
            A run started from a terminal is active. Use Stop to end it before starting a new one.
          </p>
        </div>
      ) : null}

      {status?.running && status.source === "cloud" ? (
        <div className="rounded-lg border border-sky-900/60 bg-sky-950/30 px-4 py-3">
          <p className="text-sm font-medium text-sky-200">
            The Mac is offline, so the cloud runner (GitHub Actions) is applying. Pressing Start resumes it within
            seconds (a new run starts within ~5 min if none is on standby); Stop pauses it. Counts update live.
          </p>
        </div>
      ) : null}

      {status?.scan && (status.scan.raw ?? 0) > 0 ? <ScanCard scan={status.scan} /> : null}

      {/* Error banner */}
      {error ? <ErrorNote title="Error" body={error} /> : null}

      {/* Candidate cards */}
      {loadState === "ready" && payload ? (
        <div className="space-y-6">
          {candidateIds.map((candidateId) => {
            const meta = candidateMeta(candidateId);
            if (!meta) return null;
            const rows = allRows.filter((row) => row.candidateId === candidateId);
            const stats = payload.stats.byCandidate[candidateId];
            const resumePath = resumePaths[candidateId] ?? null;
            const activeHere = status?.running && status.candidate === candidateId;

            return (
              <CandidateCard
                key={candidateId}
                meta={meta}
                stats={stats}
                rows={rows}
                resumePath={resumePath}
                loading={false}
                blocked={blocked}
                activeHere={activeHere ?? false}
                onRun={() => onRun(candidateId)}
                onResumeUploaded={(path) => onResumeUploaded(candidateId, path)}
              />
            );
          })}
        </div>
      ) : null}

      {/* Log panel */}
      {showLog ? (
        <LogPanel
          running={status?.running ?? false}
          onRunEnd={onRunEnd}
          onClose={() => setShowLog(false)}
        />
      ) : null}
    </div>
  );
}

function n(v: number | undefined): string {
  return typeof v === "number" ? v.toLocaleString("en-IN") : "—";
}

function ago(iso: string | undefined): string {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (!Number.isFinite(s)) return "";
  if (s < 90) return "just now";
  if (s < 5400) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}

function ScanCard({ scan }: { scan: ScanStats }) {
  const skipped = Object.entries(scan.skipped ?? {});
  const skippedTotal = skipped.reduce((a, [, v]) => a + v, 0);
  const cands = Object.entries(scan.candidates ?? {});
  return (
    <section className="card px-4 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="label-caps">Live job scan · real company career pages</p>
        <p className="text-xs text-zinc-500">scanned {ago(scan.scannedAt)}</p>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Num label="Live postings" value={n(scan.raw)} hint={`from ${n(scan.boards)} company boards`} big />
        <Num label="Real (fake/test removed)" value={n(scan.real)} />
        <Num
          label="Skipped ATS"
          value={n(skippedTotal)}
          hint={skipped.map(([k, v]) => `${k} ${v.toLocaleString("en-IN")}`).join(" · ") || "none"}
        />
        <Num label="On supported forms" value={n(scan.appliable)} />
        <Num label="Located in India" value={n(scan.india)} />
        <Num label="Remote (open to India)" value={n(scan.remoteOpen)} />
      </div>
      {cands.length ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {cands.map(([cid, c]) => (
            <div key={cid} className="rounded-md border border-zinc-800 px-3 py-2 text-sm text-zinc-300">
              <span className="font-medium capitalize text-zinc-100">{cid}</span>: {n(c.matched)} jobs match the
              resume · {n(c.applied)} companies applied · {n(c.open)} left to try now
            </div>
          ))}
        </div>
      ) : null}
      <p className="mt-2 text-xs text-zinc-500">
        Every round the bot re-reads all boards. It only applies to India / India-open remote roles that fit the
        resume, one role per company, and never on Greenhouse (Lever is skipped because of its captcha).
      </p>
    </section>
  );
}

function Num({ label, value, hint, big }: { label: string; value: string; hint?: string; big?: boolean }) {
  return (
    <div>
      <p className="text-[11px] uppercase tracking-wide text-zinc-500">{label}</p>
      <p className={big ? "num text-2xl font-semibold text-zinc-50" : "num text-lg font-semibold text-zinc-100"}>
        {value}
      </p>
      {hint ? <p className="text-[11px] text-zinc-500">{hint}</p> : null}
    </div>
  );
}
