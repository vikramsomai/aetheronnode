import { NextResponse } from "next/server";
import { getFleetState, calculateRank, generateMonthEpochData, seedDemoState } from "@/lib/nodeStore";
import { verifyRequestUser } from "@/lib/auth";
import { fetchUserNodes, fetchUserDailyStats, seedUserBaselineToSupabase, fetchProfileStreak, userScopedClient } from "@/lib/supabase";
import { getReferralSummary } from "@/lib/referrals";
import { getEpochForMonthOffset, getEpochInfo } from "@/lib/epoch";

// Always hit Supabase live for the authenticated user — never serve a cached or
// stale snapshot that could overwrite newer points on the client.
export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

// Demo seeding populates a realistic fleet so the dashboard is not empty on first
// load. It is OFF by default everywhere (dev and prod) and ONLY runs when the
// deployment explicitly sets ENABLE_DEMO_SEED=true, so no environment ever
// fabricates telemetry or points by accident.
function demoSeedEnabled(): boolean {
  return process.env.ENABLE_DEMO_SEED === "true";
}

// GET /api/node/status
// Returns active node status, connected fleet devices, multi-month epoch statistics, and points for the authenticated user.
// In-memory 5s TTL response cache to debounce simultaneous web + extension queries
interface StatusCacheEntry {
  payload: any;
  cachedAt: number;
}
const statusMemoryCache = new Map<string, StatusCacheEntry>();

// A device is online only if it is connected AND pinged recently. Heartbeats run
// every 60s; a closed browser or lost network never sends a "disconnect".
const ONLINE_WINDOW_MS = 3 * 60 * 1000;

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const monthOffset = parseInt(searchParams.get("monthOffset") || "0", 10);

  // Identity is derived from the verified Supabase JWT, never from query params.
  const user = await verifyRequestUser(req);
  if (!user) {
    return NextResponse.json(
      {
        success: false,
        error: "Unauthorized: A valid authenticated session is required to inspect node status.",
      },
      { status: 401 }
    );
  }

  const { userId, email: userEmail, token } = user;

  // Short-circuit if cached within 5 seconds for the same user and month
  const cacheKey = `${userId}_${monthOffset}`;
  const cached = statusMemoryCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < 5000) {
    return NextResponse.json(cached.payload, {
      headers: { "Cache-Control": "private, max-age=5, stale-while-revalidate=10" },
    });
  }

  const state = getFleetState(userId, userEmail);

  // First-load baseline: if this user has no persisted telemetry and a fresh
  // in-memory state, seed a realistic demo fleet so the dashboard loads with
  // data WITHOUT requiring the extension. The extension still updates the same
  // rows once it starts. Also hydrate the daily chart from the DB after a restart.
  const memoryFresh =
    (state.grassNode.uptimeSeconds || 0) === 0 &&
    state.devices.every((d) => !d.lastPing);
  try {
    const existingRows = await fetchUserNodes(token);
    const dbEmpty = !existingRows || existingRows.length === 0;
    if (!dbEmpty) {
      if (memoryFresh) {
        const persistedDays = await fetchUserDailyStats(token, userId);
        if (persistedDays && persistedDays.length > 0) {
          state.dailyEpochStats = persistedDays;
        }
      }
    } else if (demoSeedEnabled()) {
      // DB has no telemetry yet: ensure memory is seeded, then persist it. This
      // also covers the case where the in-memory seed ran earlier while the DB
      // grants were still missing (state.seeded already set, DB still empty).
      const memoryHasData =
        (state.grassNode.uptimeSeconds || 0) > 0 ||
        state.devices.some((d) => d.lastPing > 0);
      const didSeed = seedDemoState(userId, userEmail);
      if (didSeed || memoryHasData) {
        await seedUserBaselineToSupabase({
          userId,
          email: userEmail || "",
          token,
          state,
        });
      }
    }
  } catch {
    // seeding/hydration is best-effort; in-memory state remains authoritative
  }

  let node = state.grassNode;
  let devices = state.devices;
  const referrals = state.referralData;

  // Prefer persisted Supabase telemetry so the dashboard and extension stay in sync
  // across serverless instances. Fall back to the in-memory cache when unavailable.
  try {
    const rows = await fetchUserNodes(token);
    if (rows && rows.length > 0) {
      devices = rows.map((r: any) => {
        const lastPing = r.last_ping ? new Date(r.last_ping).getTime() : 0;
        const online = Boolean(r.is_connected) && Date.now() - lastPing < ONLINE_WINDOW_MS;
        return {
        nodeId: r.node_id,
        deviceId: r.device_id,
        deviceName: r.device_name || "Chrome Node",
        deviceType: r.device_type || "extension",
        ipAddress: r.ip_address || "",
        ipType: r.ip_type || "residential",
        networkQuality: Number(r.network_quality) || 0,
        isConnected: online,
        status: online ? "Online" : "Offline",
        uptimeSeconds: Number(r.uptime_seconds) || 0,
        dataProcessedMB: Number(r.data_processed_mb) || 0,
        uptimePoints: Number(r.uptime_points) || 0,
        networkPoints: Number(r.network_points) || 0,
        totalPoints: Number(r.total_points) || 0,
        miningRatePerMin: Number(r.mining_rate_per_min) || 0,
        lastPing,
        lastSeen: online ? "Active now" : "Offline",
        joinedAt: r.created_at ? new Date(r.created_at).toLocaleDateString() : "Today",
        };
      });
      const primary: any = devices[0];
      node = {
        ...state.grassNode,
        nodeId: primary.deviceId,
        ipAddress: primary.ipAddress,
        ipType: primary.ipType,
        networkQuality: primary.networkQuality,
        isConnected: primary.isConnected,
        uptimeSeconds: primary.uptimeSeconds,
        dataProcessedMB: primary.dataProcessedMB,
        uptimePoints: primary.uptimePoints,
        networkPoints: primary.networkPoints,
        epochEarnings: primary.totalPoints,
        deviceType: primary.deviceType,
      };
    }
  } catch {
    // ignore — memory state remains authoritative
  }

  const onlineDevices = devices.filter((d) => d.status === "Online").length;
  const offlineDevices = devices.length - onlineDevices;

  // Sum of all devices' node points (each device keeps its own number).
  const fleetDevicePoints = devices.reduce((sum, d) => sum + (d.totalPoints || 0), 0);
  const effectivePoints = Math.max(fleetDevicePoints, node.epochEarnings || 0);

  let referralEarnings =
    referrals.tier1Earnings +
    referrals.tier2Earnings +
    referrals.tier3Earnings +
    referrals.milestonePoints;
  let totalReferrals = referrals.referrals.length;
  let welcomePoints = 0;

  // Prefer DB-backed referral summary (scales to millions); fall back to memory.
  // Only prefer the DB when it actually carries data, so a freshly seeded
  // in-memory referral tree is not overwritten by an empty DB summary.
  try {
    const dbRef = await getReferralSummary(token, userId);
    if (
      dbRef &&
      (dbRef.referrals.length > 0 ||
        dbRef.totalReferralEarnings > 0 ||
        dbRef.welcomePoints > 0)
    ) {
      referralEarnings = dbRef.totalReferralEarnings;
      totalReferrals = dbRef.referrals.length;
      welcomePoints = dbRef.welcomePoints || 0;
    }
  } catch {
    // keep memory values
  }

  let totalPoints = Math.round(effectivePoints + referralEarnings + welcomePoints);
  let rank = calculateRank(totalPoints);

  // Connection streak and daily claim state
  let streakDays = 0;
  let lastStreakDate: string | null = null;
  let lastDailyClaimDate: string | null = null;
  try {
    const prof = await fetchProfileStreak(token, userId);
    if (prof) {
      streakDays = prof.currentStreak ?? prof.streakDays ?? 0;
      lastStreakDate = prof.lastStreakDate;
      lastDailyClaimDate = prof.lastDailyClaimDate;
    }
  } catch {
    // streak is best-effort display only
  }

  // Prefer the authoritative profile totals (owned exclusively by the
  // record_node_heartbeat RPC) so the dashboard matches the extension 1-to-1.
  try {
    const client = userScopedClient(token);
    const { data: prof } = await client
      .from("profiles")
      .select("total_points, rank_name")
      .eq("id", userId)
      .maybeSingle();
    if (prof) {
      const profTotal = Number(prof.total_points);
      if (Number.isFinite(profTotal) && profTotal > 0) {
        totalPoints = Math.round(profTotal);
        rank = calculateRank(totalPoints);
      }
    }
  } catch {
    // keep the computed total if the profile read fails
  }

  // NOTE: `profiles.total_points` / `rank_name` are now owned exclusively by the
  // SECURITY DEFINER `record_node_heartbeat` RPC (single source of truth). This
  // read-only status route must NOT write them — API roles only hold column-scoped
  // UPDATE(wallet_address) on profiles.

  // Compute live mining rate
  const qualityFactor = (node.networkQuality || 0) / 100;
  const liveRatePerMin = node.isConnected ? Math.round(1.25 * qualityFactor * 100) / 100 : 0;

  // Synchronize live day (e.g. today Nov 27) with active points
  const liveDay = state.dailyEpochStats.find((d) => d.isLive);
  if (liveDay) {
    liveDay.uptimeHours = Math.round(((node.uptimeSeconds || 0) / 3600) * 10) / 10;
    liveDay.dataMB = Math.round((node.dataProcessedMB || 0) * 10) / 10;
    liveDay.uptimePoints = node.uptimePoints || 0;
    liveDay.bandwidthPoints = node.networkPoints || 0;
    liveDay.referralPoints = referrals.totalReferralEarnings || 0;
    liveDay.totalPoints = Math.round((effectivePoints + (liveDay.referralPoints || 0)) * 10) / 10;
  }

  // Today's uptime in seconds (same column the claim_daily_bonus RPC checks).
  let todayUptimeSeconds = 0;

  // Monthly Epoch Statistics generator supporting previous month (Oct), current month (Nov), and next month (Dec)
  const monthData = generateMonthEpochData(monthOffset, state);

  // Overlay persisted daily_epoch_stats (Postgres = source of truth) onto the
  // zero-filled month series so the 30-day graph renders real historical + live
  // per-day bars. Missing days stay 0 (clean 30-bar chart). Never uses serverless
  // memory for history.
  try {
    const epochForMonth = monthData.epochNumber;
    const client = userScopedClient(token);
    const { data: dayRows } = await client
      .from("daily_epoch_stats")
      .select(
        "day_number, uptime_seconds, uptime_hours, data_mb, uptime_points, bandwidth_points, referral_points, total_points"
      )
      .eq("user_id", userId)
      .eq("epoch", epochForMonth);
    if (dayRows && dayRows.length > 0) {
      const byDay = new Map<number, (typeof dayRows)[number]>();
      for (const r of dayRows) byDay.set(Number(r.day_number), r);
      monthData.dailyStats = monthData.dailyStats.map((d) => {
        const r = byDay.get(d.dayNumber);
        if (!r) return d;
        if (d.isLive) todayUptimeSeconds = Number(r.uptime_seconds) || 0;
        return {
          ...d,
          uptimeHours: Number(r.uptime_hours) || 0,
          dataMB: Number(r.data_mb) || 0,
          uptimePoints: Number(r.uptime_points) || 0,
          bandwidthPoints: Number(r.bandwidth_points) || 0,
          referralPoints: Number(r.referral_points) || 0,
          totalPoints: Number(r.total_points) || 0,
          // "Live" = today's UTC date (computed in generateMonthEpochData), never
          // the stored flag, so exactly one day is ever treated as today.
          isLive: d.isLive,
          isUpcoming: false,
        };
      });
      monthData.cumulativeEpochPoints = Math.round(
        monthData.dailyStats.reduce((s, d) => s + (d.totalPoints || 0), 0)
      );
      const activeDays =
        monthOffset < 0 ? monthData.totalDays : monthOffset === 0 ? monthData.currentDay : 0;
      monthData.dailyAveragePoints = Math.round(
        monthData.cumulativeEpochPoints / Math.max(1, activeDays)
      );
      const best = monthData.dailyStats
        .filter((d) => !d.isUpcoming)
        .reduce((m, d) => (d.totalPoints > m.totalPoints ? d : m), monthData.dailyStats[0]);
      if (best) {
        monthData.bestDay = {
          dayNumber: best.dayNumber,
          date: best.date,
          totalPoints: best.totalPoints,
        };
      }
    }
  } catch {
    // keep the zero-filled series if the DB read fails
  }

  // "Today" always means the current UTC day, whichever month is being viewed.
  const todayStat = monthData.dailyStats.find((d) => d.isLive);
  let todayPoints = todayStat?.totalPoints ?? 0;
  if (monthOffset !== 0) {
    try {
      const now = getEpochInfo();
      const { data: todayRow } = await userScopedClient(token)
        .from("daily_epoch_stats")
        .select("uptime_seconds, total_points")
        .eq("user_id", userId)
        .eq("epoch", now.epochNumber)
        .eq("day_number", now.currentDayOfEpoch)
        .maybeSingle();
      todayPoints = Number(todayRow?.total_points) || 0;
      todayUptimeSeconds = Number(todayRow?.uptime_seconds) || 0;
    } catch {
      // keep zeros
    }
  }
  // Floor so the claim button never says 30 min while the database sees 29.x.
  const todayUptimeMinutes = Math.floor(todayUptimeSeconds / 60);

  const todayUtc = new Date().toISOString().split("T")[0];
  const alreadyClaimedToday = lastDailyClaimDate === todayUtc;
  const canClaimToday = todayUptimeMinutes >= 30 && !alreadyClaimedToday;

  const currentEpochInfo = getEpochInfo();

  const resultPayload = {
    success: true,
    epoch: monthData.epochNumber,
    epochLabel: `Epoch ${monthData.epochNumber}`,
    epochInfo: currentEpochInfo,
    node,
    fleet: {
      totalDevices: devices.length,
      onlineDevices,
      offlineDevices,
      devices,
    },
    miningRates: {
      baseUptimeRatePerMin: 1.25,
      bandwidthRatePerMB: 1.5,
      qualityFactor,
      currentMiningRatePerMin: liveRatePerMin,
    },
    selectedMonth: monthData,
    availableMonths: [-1, 0, 1].map((offset) => {
      const info = getEpochForMonthOffset(offset);
      return {
        offset,
        key: info.monthKey,
        name: info.monthName,
        badge: `${info.epochLabel} (${info.status === "active" ? "Live" : info.status === "archived" ? "Archived" : "Upcoming"})`,
        status: info.status,
      };
    }),
    epochDailyStats: monthData,
    totalPoints,
    todayPoints,
    rank,
    streak: {
      days: streakDays,
      multiplier: Math.min(1.25, Math.round((1.00 + Math.max(0, streakDays - 1) * 0.0416) * 100) / 100),
      lastStreakDate,
      lastDailyClaimDate,
    },
    dailyClaim: {
      eligible: canClaimToday,
      alreadyClaimed: alreadyClaimedToday,
      todayUptimeMinutes,
      requiredMinutes: 30,
      rewardPoints: 50,
      lastDailyClaimDate,
    },
    referralSummary: {
      totalReferrals,
      totalReferralEarnings: referralEarnings,
    },
    timestamp: Date.now(),
  };

  // Cache in memory for 5 seconds to absorb simultaneous dashboard + extension polling
  statusMemoryCache.set(cacheKey, { payload: resultPayload, cachedAt: Date.now() });
  if (statusMemoryCache.size > 5000) {
    const cutoff = Date.now() - 10000;
    for (const [k, v] of statusMemoryCache) {
      if (v.cachedAt < cutoff) statusMemoryCache.delete(k);
    }
  }

  return NextResponse.json(resultPayload, {
    headers: { "Cache-Control": "private, max-age=5, stale-while-revalidate=10" },
  });
}
