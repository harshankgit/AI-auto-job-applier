import { withMac } from "@/lib/mac-proxy";
import { NextResponse } from "next/server";

import { promises as fsp } from "node:fs";
import path from "node:path";

import { PATHS } from "@/lib/paths";
import { getStatus } from "@/lib/runner";
import type { RunStatus } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handleGET() {
  try {
    const status = await getStatus();
    try {
      status.scan = JSON.parse(await fsp.readFile(path.join(PATHS.dataDir, "scan_stats.json"), "utf8"));
    } catch {
      status.scan = null;
    }
    return NextResponse.json(status, { headers: { "cache-control": "no-store" } });
  } catch {
    const idle: RunStatus = {
      running: false,
      pid: null,
      startedAt: null,
      candidate: null,
      source: null,
      lastRun: null,
    };
    return NextResponse.json(idle, { headers: { "cache-control": "no-store" } });
  }
}

export const GET = withMac(handleGET);
