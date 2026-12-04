"use client";

import { useEffect, useState } from "react";

import { LeadsTable } from "@/components/leads-table";
import type { LeadsPayload } from "@/lib/types";

export default function LeadsPage() {
  const [payload, setPayload] = useState<LeadsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch("/api/leads", { cache: "no-store" });
        const data = (await res.json()) as LeadsPayload;
        setPayload(data);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "failed to load leads");
      } finally {
        setLoading(false);
      }
    };

    void load();
  }, []);

  return (
    <main className="space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <div>
        <h1 className="mb-4 text-2xl font-bold tracking-tight text-zinc-100">AI BDA — Website Leads</h1>
        <p className="text-sm text-zinc-400">
          Real local businesses and freelance projects that need a website, with a ready-to-send
          outreach email draft for each. Every lead is real — nothing is auto-sent.
        </p>
      </div>
      <LeadsTable payload={payload} loading={loading} error={error} />
    </main>
  );
}
