import { NextResponse } from "next/server";
import { getFleetState, calculateRank } from "@/lib/nodeStore";

// GET /api/node/status
// Returns the active Epoch 1 node status, connected fleet devices, daily epoch statistics, and points for the requesting user
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const userId = searchParams.get("userId") || req.headers.get("x-user-id") || null;
  const userEmail = searchParams.get("userEmail") || req.headers.get("x-user-email") || null;

  // Security gate: require active user session
  if (!userId) {
    return NextResponse.json(
      {
        success: false,
        error: "Unauthorized: Active authenticated session required to inspect node status.",
      },
      { status: 401 }
    );
  }

  const state = getFleetState(userId, userEmail);
  const node = state.grassNode;
  const referrals = state.referralData;
  const devices = state.devices;
  const dailyStats = state.dailyEpochStats;

  const onlineDevices = devices.filter((d) => d.status === "Online").length;
  const offlineDevices = devices.length - onlineDevices;

  // Harmonize points between fleet devices and node earnings
  const fleetDevicePoints = devices.reduce((sum, d) => sum + (d.totalPoints || 0), 0);
  const effectivePoints = Math.max(fleetDevicePoints, node.epochEarnings || 0);
  if (devices.length > 0 && (devices[0].totalPoints || 0) < effectivePoints) {
    devices[0].totalPoints = effectivePoints;
  }

  const referralEarnings =
    referrals.tier1Earnings +
    referrals.tier2Earnings +
    referrals.tier3Earnings +
    referrals.milestonePoints;

  const totalPoints = Math.round(effectivePoints + referralEarnings);
  const rank = calculateRank(totalPoints);

  // Compute live mining rate
  const qualityFactor = (node.networkQuality || 0) / 100;
  const liveRatePerMin = node.isConnected ? Math.round(1.25 * qualityFactor * 100) / 100 : 0;

  // Synchronize live Day 7 statistics with current points
  const liveDay = dailyStats.find((d) => d.isLive);
  if (liveDay) {
    liveDay.uptimeHours = Math.round(((node.uptimeSeconds || 0) / 3600) * 10) / 10;
    liveDay.dataMB = Math.round((node.dataProcessedMB || 0) * 10) / 10;
    liveDay.uptimePoints = node.uptimePoints || 0;
    liveDay.bandwidthPoints = node.networkPoints || 0;
    liveDay.totalPoints = Math.round((effectivePoints + (liveDay.referralPoints || 0)) * 10) / 10;
  }

  // Epoch Daily Statistics calculations
  const cumulativeEpochPoints = Math.round(dailyStats.reduce((sum, d) => sum + d.totalPoints, 0));
  const dailyAveragePoints = Math.round(cumulativeEpochPoints / Math.max(1, dailyStats.length));
  const bestDay = dailyStats.reduce((max, d) => (d.totalPoints > max.totalPoints ? d : max), dailyStats[0]);

  return NextResponse.json({
    success: true,
    epoch: 1, // Epoch 1 (Genesis)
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
    epochDailyStats: {
      epochNumber: 1,
      currentDay: 7,
      totalDays: 30,
      cumulativeEpochPoints,
      dailyAveragePoints,
      bestDay: {
        dayNumber: bestDay?.dayNumber || 1,
        date: bestDay?.date || "Nov 18",
        totalPoints: bestDay?.totalPoints || 0,
      },
      dailyStats,
    },
    totalPoints,
    rank,
    referralSummary: {
      totalReferrals: referrals.referrals.length,
      totalReferralEarnings: referrals.totalReferralEarnings,
    },
    timestamp: Date.now(),
  });
}
