"use client";
import { useEffect, useState } from "react";
import { JobsTable } from "@/components/jobs-table";
import type { JobsPayload } from "@/lib/types";

export default function JobsPage() {
  const [payload, setPayload] = useState<JobsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch("/api/jobs", { cache: "no-store" });
        const data = (await res.json()) as JobsPayload;
        setPayload(data);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "failed to load jobs");
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, []);

  return (
    <main className="space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <h1 className="mb-4 text-2xl font-bold tracking-tight text-zinc-100">Daily Jobs</h1>
        <p className="text-sm text-zinc-400">
          Fresh India and remote jobs discovered each run, with a direct apply link for each. Refreshes every discovery cycle.
        </p>
      </div>
      <JobsTable payload={payload} loading={loading} error={error} />
    </main>
  );
}
