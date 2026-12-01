import { NextResponse } from "next/server";
import { getEpochInfo } from "@/lib/epoch";
import { statelessAnonClient } from "@/lib/supabaseAdmin";

// GET /api/health
// Lightweight, unauthenticated liveness endpoint. The Aetheron extension probes
// this (alongside /api/network/stats and /) to measure real round-trip latency and
// connection stability from the user's residential connection. It must stay fast
// and cache-free so the RTT measurement reflects genuine network responsiveness.
//
// GET /api/health?deep=1 also checks the database (for uptime monitors such as
// Better Stack, UptimeRobot or Vercel checks). It returns 503 when the database
// cannot be reached, so the monitor alerts.
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const base = {
    service: "aetheron-node",
    protocol: getEpochInfo().epochLabel,
    timestamp: Date.now(),
  };
  const headers = { "Cache-Control": "no-store" };

  if (new URL(req.url).searchParams.get("deep") !== "1") {
    return NextResponse.json({ status: "ok", ...base }, { headers });
  }

  const started = Date.now();
  try {
    const { error } = await statelessAnonClient().rpc("get_network_stats");
    const dbMs = Date.now() - started;
    if (error) {
      return NextResponse.json({ status: "degraded", database: "error", dbMs, ...base }, { status: 503, headers });
    }
    return NextResponse.json({ status: "ok", database: "ok", dbMs, ...base }, { headers });
  } catch {
    return NextResponse.json(
      { status: "degraded", database: "unreachable", dbMs: Date.now() - started, ...base },
      { status: 503, headers }
    );
  }
}
