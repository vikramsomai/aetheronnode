import { NextResponse } from "next/server";

// GET /api/health
// Lightweight, unauthenticated liveness endpoint. The Aetheron extension probes
// this (alongside /api/network/stats and /) to measure real round-trip latency and
// connection stability from the user's residential connection. It must stay fast
// and cache-free so the RTT measurement reflects genuine network responsiveness.
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    {
      status: "ok",
      service: "aetheron-node",
      protocol: "Epoch 1 Genesis",
      timestamp: Date.now(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}