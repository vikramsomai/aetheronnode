import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";

// GET /api/network/stats
// Public, cacheable aggregate network stats for the landing ticker. Backed by the
// SECURITY DEFINER `get_network_stats` RPC (fleet-wide counts only, no PII) and
// cached in-process for 60s so a 100k-user landing does not hammer Postgres.

interface NetworkStats {
  totalNodes: number;
  onlineNodes: number;
  operators: number;
  totalPoints: number;
  updatedAt: number;
}

const CACHE_TTL_MS = 60_000;
let cache: { at: number; data: NetworkStats } | null = null;

const EMPTY: NetworkStats = {
  totalNodes: 0,
  onlineNodes: 0,
  operators: 0,
  totalPoints: 0,
  updatedAt: 0,
};

export async function GET() {
  const now = Date.now();
  if (cache && now - cache.at < CACHE_TTL_MS) {
    return NextResponse.json(
      { success: true, stats: cache.data, cached: true },
      { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" } }
    );
  }

  let data = EMPTY;
  try {
    const { data: rpcData, error } = await supabase.rpc("get_network_stats");
    if (!error && rpcData) {
      const r = rpcData as Record<string, unknown>;
      data = {
        totalNodes: Number(r.totalNodes) || 0,
        onlineNodes: Number(r.onlineNodes) || 0,
        operators: Number(r.operators) || 0,
        totalPoints: Number(r.totalPoints) || 0,
        updatedAt: Number(r.updatedAt) || Math.floor(now / 1000),
      };
    }
  } catch {
    // fall through with empty/previous cache
  }

  cache = { at: now, data };
  return NextResponse.json(
    { success: true, stats: data, cached: false },
    { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" } }
  );
}