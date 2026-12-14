import { withMac } from "@/lib/mac-proxy";
import { NextResponse } from "next/server";
import { computeJobsStats, loadJobs } from "@/lib/jobs";
import type { JobsPayload } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleGET() {
  try {
    const payload = await loadJobs();
    return NextResponse.json(payload, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    const fallback: JobsPayload = {
      rows: [],
      stats: computeJobsStats([]),
      source: "none",
      error: err instanceof Error ? err.message : String(err),
      updatedAt: null,
    };
    return NextResponse.json(fallback, { headers: { "cache-control": "no-store" } });
  }
}

export const GET = withMac(handleGET);
