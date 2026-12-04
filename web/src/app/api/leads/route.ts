import { withMac } from "@/lib/mac-proxy";
import { NextResponse } from "next/server";

import { computeLeadsStats, loadLeads } from "@/lib/leads";
import type { LeadsPayload } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Always 200: an unreadable source degrades to an empty set plus `error`. */
async function handleGET() {
  try {
    const payload = await loadLeads();
    return NextResponse.json(payload, {
      headers: { "cache-control": "no-store" },
    });
  } catch (err) {
    const fallback: LeadsPayload = {
      rows: [],
      stats: computeLeadsStats([]),
      source: "none",
      error: err instanceof Error ? err.message : String(err),
    };
    return NextResponse.json(fallback, { headers: { "cache-control": "no-store" } });
  }
}

export const GET = withMac(handleGET);
