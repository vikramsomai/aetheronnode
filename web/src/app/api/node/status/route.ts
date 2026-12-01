import { NextResponse } from "next/server";
import { calculateRank, generateMonthEpochData } from "@/lib/nodeStore";
import { verifyRequestUser } from "@/lib/auth";
import { fetchUserNodes, fetchProfileStreak, userScopedClient } from "@/lib/supabase";
import { getReferralSummary } from "@/lib/referrals";
import { getEpochForMonthOffset, getEpochInfo } from "@/lib/epoch";

// Always hit Supabase live for the authenticated user — never serve a cached or
// stale snapshot that could overwrite newer points on the client.
export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

// Pioneer Boost window (must match record_node_heartbeat).
const PIONEER_BOOST_ENDS_AT = Date.UTC(2027, 0, 1);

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
  const parsedOffset = parseInt(searchParams.get("monthOffset") || "0", 10);
  // Any month from Genesis (Nov 2026) up to one month ahead.
  const monthOffset = Number.isFinite(parsedOffset) ? Math.min(1, Math.max(-240, parsedOffset)) : 0;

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

  // Everything here is read from the database, the single source of truth. No
  // per-instance memory is used, so every server instance gives the same answer.
  let devices: any[] = [];
  let node: any = {
    nodeId: "",
    ipAddress: "",
    ipType: "residential",
    networkQuality: 0,
    isConnected: false,
    uptimeSeconds: 0,
    dataProcessedMB: 0,
    uptimePoints: 0,
    networkPoints: 0,
    epochEarnings: 0,
    deviceType: "extension",
  };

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
        miningRatePerMin: online ? Number(r.mining_rate_per_min) || 0 : 0,
        lastPing,
        lastSeen: online ? "Active now" : "Offline",
        joinedAt: r.created_at ? new Date(r.created_at).toLocaleDateString() : "Today",
      };
    });
    // The node card shows the device that pinged most recently.
    const primary = devices[0];
    node = {
      nodeId: primary.nodeId,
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

  const onlineDevices = devices.filter((d) => d.status === "Online").length;
  const offlineDevices = devices.length - onlineDevices;

  let referralEarnings = 0;
  let totalReferrals = 0;
  let milestonesReached = 0;
  let milestonePoints = 0;
  try {
    const dbRef = await getReferralSummary(token, userId);
    if (dbRef) {
      referralEarnings = dbRef.totalReferralEarnings;
      totalReferrals = dbRef.referrals.length;
      milestonesReached = dbRef.milestonesReached;
      milestonePoints = dbRef.milestonePoints;
    }
  } catch {
    // shown as 0 if the read fails
  }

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
    // streak is display only
  }

  // The account total lives on the profile (maintained by the database).
  let totalPoints = 0;
  let pioneerNumber: number | null = null;
  try {
    const { data: prof } = await userScopedClient(token)
      .from("profiles")
      .select("total_points, pioneer_number")
      .eq("id", userId)
      .maybeSingle();
    totalPoints = Math.round(Number(prof?.total_points) || 0);
    pioneerNumber = prof?.pioneer_number ?? null;
  } catch {
    // keep 0
  }
  const rank = calculateRank(totalPoints);

  const streakMultiplier = Math.min(1.25, Math.round((1.0 + Math.max(0, streakDays - 1) * 0.0416) * 100) / 100);
  const pioneerActive = pioneerNumber !== null && Date.now() < PIONEER_BOOST_ENDS_AT;
  const pioneerMultiplier = pioneerActive ? 2 : 1;

  // Live rate, same formula as record_node_heartbeat (0.25 quality floor).
  const qualityFactor = Math.max(0.25, Math.min(1, (node.networkQuality || 0) / 100));
  const liveRatePerMin = node.isConnected
    ? Math.round(1.25 * qualityFactor * streakMultiplier * pioneerMultiplier * 100) / 100
    : 0;

  // Today's uptime in seconds (same column the claim_daily_bonus RPC checks).
  let todayUptimeSeconds = 0;

  // Monthly Epoch Statistics generator supporting previous month (Oct), current month (Nov), and next month (Dec)
  const monthData = generateMonthEpochData(monthOffset);

  // Overlay persisted daily_epoch_stats (Postgres = source of truth) onto the
  // zero-filled month series so the 30-day graph renders real historical + live
  // per-day bars. Missing days stay 0 (clean 30-bar chart). Never uses serverless
  // memory for history.
  try {
    const epochForMonth = monthData.ledgerMonth; // database key, not the season epoch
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
          uptimeHours: Number(r.uptime_seconds)
            ? Math.round((Number(r.uptime_seconds) / 3600) * 10) / 10
            : Number(r.uptime_hours) || 0,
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

  // Full history: one entry per UTC day from the user's start date to today, so
  // the dashboard can show every day ever earned (and the last 7/14 days across a
  // month boundary). Start = the earlier of signup and the first recorded day,
  // never before Genesis (2026-11-01).
  const GENESIS = Date.UTC(2026, 10, 1);
  const DAY_MS = 86400000;
  const nowUtc = new Date();
  const todayMs = Date.UTC(nowUtc.getUTCFullYear(), nowUtc.getUTCMonth(), nowUtc.getUTCDate());
  let historyStartMs = todayMs;
  let historyDays: Array<Record<string, unknown>> = [];
  try {
    const client = userScopedClient(token);
    const [{ data: allRows }, { data: prof }] = await Promise.all([
      client
        .from("daily_epoch_stats")
        .select(
          "epoch, day_number, uptime_seconds, uptime_hours, data_mb, uptime_points, bandwidth_points, referral_points, total_points"
        )
        .eq("user_id", userId)
        .order("epoch", { ascending: true })
        .order("day_number", { ascending: true }),
      client.from("profiles").select("created_at").eq("id", userId).maybeSingle(),
    ]);

    // epoch N is the Nth calendar month from Nov 2026.
    const byDate = new Map<number, any>();
    for (const r of allRows || []) {
      const year = 2026;
      const monthIndex = 10 + (Number(r.epoch) - 1);
      const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
      const day = Number(r.day_number);
      if (day < 1 || day > daysInMonth) continue; // legacy pre-launch rows
      byDate.set(Date.UTC(year, monthIndex, day), r);
    }
    const firstRowMs = byDate.size ? Math.min(...byDate.keys()) : todayMs;
    const signupMs = prof?.created_at
      ? (() => {
          const d = new Date(prof.created_at);
          return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
        })()
      : todayMs;
    historyStartMs = Math.max(GENESIS, Math.min(firstRowMs, signupMs, todayMs));

    const total = Math.min(1000, Math.round((todayMs - historyStartMs) / DAY_MS) + 1);
    historyDays = Array.from({ length: total }, (_, i) => {
      const ms = todayMs - (total - 1 - i) * DAY_MS;
      const d = new Date(ms);
      const r = byDate.get(ms);
      const seconds = Number(r?.uptime_seconds) || 0;
      return {
        date: `${d.toLocaleString("en-US", { month: "short", timeZone: "UTC" })} ${d.getUTCDate()}`,
        isoDate: d.toISOString().slice(0, 10),
        dayNumber: d.getUTCDate(),
        uptimeHours: seconds ? Math.round((seconds / 3600) * 10) / 10 : Number(r?.uptime_hours) || 0,
        dataMB: Number(r?.data_mb) || 0,
        uptimePoints: Number(r?.uptime_points) || 0,
        bandwidthPoints: Number(r?.bandwidth_points) || 0,
        referralPoints: Number(r?.referral_points) || 0,
        totalPoints: Number(r?.total_points) || 0,
        isLive: ms === todayMs,
        isUpcoming: false,
      };
    });
  } catch {
    // history is best-effort; the month view still renders
  }
  const historyStart = new Date(historyStartMs);
  const firstMonthOffset =
    (historyStart.getUTCFullYear() - nowUtc.getUTCFullYear()) * 12 +
    (historyStart.getUTCMonth() - nowUtc.getUTCMonth());
  const monthOffsets = Array.from({ length: 1 - firstMonthOffset + 1 }, (_, i) => firstMonthOffset + i);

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
        .eq("epoch", now.ledgerMonth)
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
    season: monthData.seasonNumber,
    epochLabel: monthData.epochLabel,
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
    historyStartDate: new Date(historyStartMs).toISOString().slice(0, 10),
    historyDays,
    availableMonths: monthOffsets.map((offset) => {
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
      multiplier: streakMultiplier,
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
      milestonesReached,
      milestonePoints,
    },
    pioneer: {
      number: pioneerNumber,
      active: pioneerActive,
      multiplier: pioneerMultiplier,
      endsAt: new Date(PIONEER_BOOST_ENDS_AT).toISOString(),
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
