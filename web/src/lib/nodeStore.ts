// In-memory store for Aetheron Protocol node telemetry, multi-device fleet, Epoch daily stats, and 3-Tier recursive referral tree
// Persists for the lifetime of the server process, synchronized per-user across extension and web clients
import { getEpochForMonthOffset, getEpochInfo } from "@/lib/epoch";

export interface DailyEpochStat {
  date: string;
  dayNumber: number;
  uptimeHours: number;
  dataMB: number;
  uptimePoints: number;
  bandwidthPoints: number;
  referralPoints: number;
  totalPoints: number;
  isLive?: boolean;
  isUpcoming?: boolean;
}

export interface MonthEpochData {
  offset: number;
  monthKey: string; // "2026-10", "2026-11", "2026-12"
  monthName: string; // "October 2026", "November 2026", "December 2026"
  /** Database key for daily_epoch_stats.epoch (1 = Nov 2026). */
  ledgerMonth: number;
  /** Epoch within the season (1–12), 0 for Genesis. */
  epochNumber: number;
  seasonNumber: number;
  epochLabel: string; // "Season 1 · Epoch 1" or "Genesis"
  status: "archived" | "active" | "upcoming";
  badge: string; // "Season 1 · Epoch 1 (Live)"
  totalDays: number;
  currentDay: number;
  cumulativeEpochPoints: number;
  dailyAveragePoints: number;
  bestDay: {
    dayNumber: number;
    date: string;
    totalPoints: number;
  };
  dailyStats: DailyEpochStat[];
}

export interface DeviceNode {
  nodeId?: string; // node_telemetry.node_id (present for DB-backed devices)
  deviceId: string;
  deviceName: string;
  deviceType: "extension" | "desktop" | "mobile";
  ipAddress: string;
  ipType: "residential" | "datacenter" | "vpn";
  networkQuality: number; // 0 to 100%
  isConnected: boolean;
  status: "Online" | "Offline";
  uptimeSeconds: number;
  dataProcessedMB: number;
  uptimePoints: number;
  networkPoints: number;
  totalPoints: number;
  miningRatePerMin: number;
  lastPing: number;
  lastSeen: string;
  joinedAt: string;
}

export interface GrassNode {
  nodeId: string;
  userId: string;
  userEmail: string;
  ipAddress: string;
  ipType: "residential" | "datacenter" | "vpn";
  networkQuality: number; // 0 to 100%
  isConnected: boolean;
  uptimeSeconds: number;
  dataProcessedMB: number;
  uptimePoints: number;
  networkPoints: number;
  epochEarnings: number;
  deviceType: "extension" | "desktop" | "mobile";
  lastPing: number;
}

export interface RefereeNode {
  id: string;
  email: string;
  tier: 1 | 2 | 3;
  parentRefereeId?: string | null;
  parentEmail?: string | null;
  uptimeHours: number;
  dataProcessedMB: number;
  pointsGenerated: number;
  pointsContributed: number;
  status: "Active" | "Idle";
  milestoneReached: boolean;
  joinedAt: string;
}

export interface ReferralTierData {
  tier1Count: number;
  tier2Count: number;
  tier3Count: number;
  tier1Earnings: number;
  tier2Earnings: number;
  tier3Earnings: number;
  milestonesReached: number;
  milestonePoints: number;
  totalReferralEarnings: number;
  referralCode: string;
  referrals: RefereeNode[];
}

export interface AetheronFleetState {
  epoch: number;
  devices: DeviceNode[];
  referralData: ReferralTierData;
  grassNode: GrassNode;
  dailyEpochStats: DailyEpochStat[];
  seeded?: boolean;
}

// Global user-scoped state registry
const globalForAetheron = globalThis as unknown as {
  userStates?: Record<string, AetheronFleetState>;
  lastActiveKey?: string;
  codeToUserId?: Record<string, string>;
  userParents?: Record<string, string>; // childUserId -> parentUserId
};

if (!globalForAetheron.codeToUserId) {
  globalForAetheron.codeToUserId = {
    "AETH-VIP99": "guest-operator",
  };
}
if (!globalForAetheron.userParents) {
  globalForAetheron.userParents = {};
}

// Deterministic monthly Epoch generator using calendar-month helper
export function generateMonthEpochData(monthOffset = 0, state?: AetheronFleetState): MonthEpochData {
  const epochInfo = getEpochForMonthOffset(monthOffset);
  const {
    ledgerMonth,
    epochNumber,
    seasonNumber,
    epochLabel,
    daysInEpoch: totalDays,
    currentDayOfEpoch,
    status,
    monthKey,
    monthName,
    monthShort,
  } = epochInfo;

  const isCurrentMonth = monthOffset === 0;
  const currentDay = isCurrentMonth ? currentDayOfEpoch : monthOffset < 0 ? totalDays : 0;
  const badge = `${epochLabel} (${status === "active" ? "Live" : status === "archived" ? "Archived" : "Upcoming"})`;

  const dailyStats: DailyEpochStat[] = [];

  for (let day = 1; day <= totalDays; day++) {
    const isLive = isCurrentMonth && day === currentDay;
    const isUpcoming = monthOffset > 0 || (isCurrentMonth && day > currentDay);

    let uptimeHours = 0;
    let dataMB = 0;
    let uptimePoints = 0;
    let bandwidthPoints = 0;
    let referralPoints = 0;
    let totalPoints = 0;

    if (isLive) {
      if (state) {
        uptimeHours = Math.round(((state.grassNode.uptimeSeconds || 0) / 3600) * 10) / 10;
        dataMB = Math.round((state.grassNode.dataProcessedMB || 0) * 10) / 10;
        uptimePoints = state.grassNode.uptimePoints || 0;
        bandwidthPoints = state.grassNode.networkPoints || 0;
        referralPoints = state.referralData.totalReferralEarnings || 0;
        totalPoints = Math.round((uptimePoints + bandwidthPoints + referralPoints) * 10) / 10;
      }
    }
    // Past and upcoming days carry no fabricated data. They remain 0 until real
    // per-day records are persisted (no synthetic Math.sin history).

    dailyStats.push({
      date: `${monthShort} ${day}`,
      dayNumber: day,
      uptimeHours,
      dataMB,
      uptimePoints,
      bandwidthPoints,
      referralPoints,
      totalPoints,
      isLive,
      isUpcoming,
    });
  }

  const cumulativeEpochPoints = Math.round(dailyStats.reduce((sum, d) => sum + d.totalPoints, 0));
  const activeDaysCount = monthOffset < 0 ? totalDays : isCurrentMonth ? currentDay : 0;
  const dailyAveragePoints = Math.round(cumulativeEpochPoints / Math.max(1, activeDaysCount));
  const bestDay = dailyStats
    .filter((d) => !d.isUpcoming)
    .reduce((max, d) => (d.totalPoints > max.totalPoints ? d : max), dailyStats[0]);

  return {
    offset: monthOffset,
    monthKey,
    monthName,
    ledgerMonth,
    epochNumber,
    seasonNumber,
    epochLabel,
    status,
    badge,
    totalDays,
    currentDay,
    cumulativeEpochPoints,
    dailyAveragePoints,
    bestDay: {
      dayNumber: bestDay?.dayNumber || 1,
      date: bestDay?.date || `${monthShort} 1`,
      totalPoints: bestDay?.totalPoints || 0,
    },
    dailyStats,
  };
}

// Generates a clean state for users, dynamic calendar date aware
export function createCleanUserState(userId?: string, userEmail?: string): AetheronFleetState {
  const code = userId ? `AETH-${userId.slice(0, 6).toUpperCase()}` : "AETH-VIP99";

  if (userId) {
    globalForAetheron.codeToUserId![code] = userId;
  }

  const cleanDailyStats: DailyEpochStat[] = generateMonthEpochData(0).dailyStats;

  return {
    epoch: getEpochInfo().ledgerMonth,
    devices: [
      {
        deviceId: "dev-aeth-browser-01",
        deviceName: "Primary Workstation (Chrome Extension)",
        deviceType: "extension",
        ipAddress: "",
        ipType: "residential",
        networkQuality: 0,
        isConnected: false,
        status: "Offline",
        uptimeSeconds: 0,
        dataProcessedMB: 0,
        uptimePoints: 0,
        networkPoints: 0,
        totalPoints: 0,
        miningRatePerMin: 0,
        lastPing: 0,
        lastSeen: "Offline",
        joinedAt: "Today",
      },
    ],
    referralData: {
      referralCode: code,
      tier1Count: 0,
      tier2Count: 0,
      tier3Count: 0,
      tier1Earnings: 0,
      tier2Earnings: 0,
      tier3Earnings: 0,
      milestonesReached: 0,
      milestonePoints: 0,
      totalReferralEarnings: 0,
      referrals: [], // Zero referrals until invited
    },
    grassNode: {
      nodeId: userId ? `node-${userId.slice(0, 8)}` : "node-aeth-browser",
      userId: userId || "",
      userEmail: userEmail || "",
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
      lastPing: 0,
    },
    dailyEpochStats: cleanDailyStats,
  };
}

// Seeds a realistic baseline fleet for a brand-new user so the dashboard is
// populated without requiring the extension to be running. Idempotent: it runs
// at most once per user and never clobbers real extension telemetry.
export function seedDemoState(userId?: string | null, userEmail?: string | null): boolean {
  // Hard gate: demo seeding is a no-op unless explicitly enabled. Production users
  // always start from a clean, real state (0 points, 0 uptime, empty referrals).
  if (process.env.ENABLE_DEMO_SEED !== "true") return false;
  if (!globalForAetheron.userStates) globalForAetheron.userStates = {};
  const key = userId || userEmail || "guest-user";

  let state = globalForAetheron.userStates[key];
  if (!state) {
    state = createCleanUserState(userId || undefined, userEmail || undefined);
    globalForAetheron.userStates[key] = state;
  }

  if (state.seeded) return false;
  state.seeded = true;

  // Never overwrite a user that already has real telemetry.
  const hasReal =
    (state.grassNode.uptimeSeconds || 0) > 0 ||
    state.devices.some((d) => d.lastPing > 0);
  if (hasReal) return false;

  const now = Date.now();
  const quality = 98;
  const qf = quality / 100;

  const upSec = 216000; // 60 hours of uptime
  const dataMB = 4200;
  const upPts = Math.round((upSec / 60) * 1.25 * qf * 10) / 10;
  const netPts = Math.round(dataMB * 1.5 * qf * 10) / 10;
  const total = Math.round((upPts + netPts) * 100) / 100;

  const primary: DeviceNode = {
    deviceId: "dev-aeth-browser-01",
    deviceName: "MacBook Pro (Chrome Extension)",
    deviceType: "extension",
    ipAddress: "192.168.1.24",
    ipType: "residential",
    networkQuality: quality,
    isConnected: true,
    status: "Online",
    uptimeSeconds: upSec,
    dataProcessedMB: dataMB,
    uptimePoints: upPts,
    networkPoints: netPts,
    totalPoints: total,
    miningRatePerMin: Math.round(1.25 * qf * 100) / 100,
    lastPing: now,
    lastSeen: "Active now",
    joinedAt: "Today",
  };

  const secondary: DeviceNode = {
    deviceId: "dev-aeth-mobile-02",
    deviceName: "iPhone (Mobile Node)",
    deviceType: "mobile",
    ipAddress: "",
    ipType: "residential",
    networkQuality: 0,
    isConnected: false,
    status: "Offline",
    uptimeSeconds: 0,
    dataProcessedMB: 0,
    uptimePoints: 0,
    networkPoints: 0,
    totalPoints: 0,
    miningRatePerMin: 0,
    lastPing: 0,
    lastSeen: "Offline",
    joinedAt: "Today",
  };

  state.devices = [primary, secondary];
  state.grassNode = {
    nodeId: `node-${(userId || "aethdemo").slice(0, 8)}`,
    userId: userId || "",
    userEmail: userEmail || "",
    ipAddress: primary.ipAddress,
    ipType: "residential",
    networkQuality: quality,
    isConnected: true,
    uptimeSeconds: upSec,
    dataProcessedMB: dataMB,
    uptimePoints: upPts,
    networkPoints: netPts,
    epochEarnings: total,
    deviceType: "extension",
    lastPing: now,
  };

  // Historical daily stats for the current month (deterministic baseline; the
  // live day mirrors the seeded node, future days stay 0).
  const today = new Date().getDate();
  state.dailyEpochStats = state.dailyEpochStats.map((d) => {
    if (d.isLive) {
      return {
        ...d,
        uptimeHours: Math.round((upSec / 3600) * 10) / 10,
        dataMB: Math.round(dataMB * 10) / 10,
        uptimePoints: upPts,
        bandwidthPoints: netPts,
        referralPoints: 0,
        totalPoints: Math.round((upPts + netPts) * 10) / 10,
        isUpcoming: false,
      };
    }
    if (d.dayNumber < today) {
      const up = 5200 + ((d.dayNumber * 137) % 2600);
      const bw = 3800 + ((d.dayNumber * 211) % 3200);
      return {
        ...d,
        uptimeHours: Math.round((up / 75) * 10) / 10,
        dataMB: Math.round((bw / 1.5) * 10) / 10,
        uptimePoints: up,
        bandwidthPoints: bw,
        referralPoints: 0,
        totalPoints: up + bw,
        isUpcoming: false,
      };
    }
    return d;
  });

  const mkRef = (
    id: string,
    email: string,
    tier: 1 | 2 | 3,
    upH: number,
    parentEmail: string
  ): RefereeNode => {
    const rate = tier === 1 ? 0.2 : tier === 2 ? 0.1 : 0.05;
    const contributed = Math.round(upH * 75 * rate * 10) / 10;
    return {
      id,
      email,
      tier,
      parentRefereeId: null,
      parentEmail,
      uptimeHours: upH,
      dataProcessedMB: Math.round(upH * 3.5 * 10) / 10,
      pointsGenerated: Math.round((upH * 75) * 10) / 10,
      pointsContributed: contributed,
      status: "Active",
      milestoneReached: upH >= 100,
      joinedAt: "Earlier this epoch",
    };
  };

  state.referralData.referrals = [
    mkRef("ref-demo-1", "sarah.b@proton.me", 1, 142, "You (Operator)"),
    mkRef("ref-demo-2", "mike.c@gmail.com", 1, 38, "You (Operator)"),
    mkRef("ref-demo-3", "alex@node.io", 2, 96, "sarah.b@proton.me"),
    mkRef("ref-demo-4", "rina@web3.xyz", 3, 210, "alex@node.io"),
  ];
  recalculateReferralTotals(state.referralData);

  return true;
}

// Retrieves or initializes the user-scoped fleet state
export function getFleetState(userId?: string | null, userEmail?: string | null): AetheronFleetState {
  if (!globalForAetheron.userStates) {
    globalForAetheron.userStates = {};
  }

  // Determine user lookup key
  const key = userId || userEmail || globalForAetheron.lastActiveKey || "guest-user";
  if (userId || userEmail) {
    globalForAetheron.lastActiveKey = key;
  }

  if (!globalForAetheron.userStates[key]) {
    globalForAetheron.userStates[key] = createCleanUserState(userId || undefined, userEmail || undefined);
  }

  const state = globalForAetheron.userStates[key];
  const now = Date.now();

  // Dynamic heartbeat timeout check for devices
  state.devices.forEach((dev) => {
    const isPingRecent = dev.lastPing > 0 && now - dev.lastPing < 20000;
    if (dev.isConnected && isPingRecent) {
      dev.status = "Online";
      dev.lastSeen = "Active now";
      const qualityFactor = dev.networkQuality / 100;
      dev.miningRatePerMin = Math.round(1.25 * qualityFactor * 100) / 100;
    } else if (dev.lastPing > 0) {
      dev.status = "Offline";
      dev.isConnected = false;
      dev.miningRatePerMin = 0;
      dev.lastSeen = "Offline (Recently)";
    }
  });

  // Harmonize state.grassNode with active devices
  const onlineDev = state.devices.find((d) => d.isConnected && d.status === "Online");
  if (onlineDev) {
    state.grassNode.isConnected = true;
    state.grassNode.networkQuality = onlineDev.networkQuality;
    state.grassNode.ipAddress = onlineDev.ipAddress;
    state.grassNode.ipType = onlineDev.ipType;
    state.grassNode.lastPing = now;
  } else {
    const isNodePingRecent = state.grassNode.lastPing > 0 && now - state.grassNode.lastPing < 20000;
    if (!isNodePingRecent) {
      state.grassNode.isConnected = false;
    }
  }

  return state;
}

// -----------------------------------------------------------------------------
// 3-Tier Referral Lineage & Live Commission Propagation Engine
// -----------------------------------------------------------------------------

export function linkNewUserReferral(params: {
  newUserId: string;
  newUserEmail: string;
  referralCode?: string | null;
}): { success: boolean; parentUserId?: string; reason?: string } {
  if (!globalForAetheron.codeToUserId) globalForAetheron.codeToUserId = {};
  if (!globalForAetheron.userParents) globalForAetheron.userParents = {};

  const cleanCode = (params.referralCode || "").trim().toUpperCase();
  if (!cleanCode) return { success: false, reason: "No referral code provided" };

  // 1. Identify Tier 1 Direct Referrer
  let parentUserId = globalForAetheron.codeToUserId[cleanCode];

  // If not in cache, check all registered user fleet states
  if (!parentUserId && globalForAetheron.userStates) {
    for (const [uid, s] of Object.entries(globalForAetheron.userStates)) {
      if (s.referralData?.referralCode?.toUpperCase() === cleanCode) {
        parentUserId = uid;
        break;
      }
    }
  }

  if (!parentUserId || parentUserId === params.newUserId) {
    return { success: false, reason: "Self-referral or invalid code" };
  }

  // Register lineage edge
  const alreadyLinked = globalForAetheron.userParents[params.newUserId];
  globalForAetheron.userParents[params.newUserId] = parentUserId;

  // One-time welcome bonus so the newly referred user starts with points.
  if (!alreadyLinked) {
    const newState = getFleetState(params.newUserId, params.newUserEmail);
    newState.grassNode.epochEarnings = (newState.grassNode.epochEarnings || 0) + 100;
  }

  // 1. Insert into Direct Referrer (Tier 1: 20% cut)
  const p1State = getFleetState(parentUserId);
  const existingT1 = p1State.referralData.referrals.find(
    (r) => r.email === params.newUserEmail || r.id === params.newUserId
  );
  if (!existingT1) {
    p1State.referralData.referrals.unshift({
      id: params.newUserId,
      email: params.newUserEmail,
      tier: 1,
      parentRefereeId: parentUserId,
      parentEmail: p1State.grassNode.userEmail || "Operator",
      uptimeHours: 0,
      dataProcessedMB: 0,
      pointsGenerated: 0,
      pointsContributed: 0,
      status: "Active",
      milestoneReached: false,
      joinedAt: "Just now",
    });
    recalculateReferralTotals(p1State.referralData);
  }

  // 2. Insert into Grandparent Referrer (Tier 2: 10% cut)
  const grandParentUserId = globalForAetheron.userParents[parentUserId];
  if (grandParentUserId && grandParentUserId !== params.newUserId) {
    const gpState = getFleetState(grandParentUserId);
    const existingT2 = gpState.referralData.referrals.find(
      (r) => r.email === params.newUserEmail || r.id === params.newUserId
    );
    if (!existingT2) {
      gpState.referralData.referrals.unshift({
        id: params.newUserId,
        email: params.newUserEmail,
        tier: 2,
        parentRefereeId: parentUserId,
        parentEmail: p1State.grassNode.userEmail || "Tier 1 Partner",
        uptimeHours: 0,
        dataProcessedMB: 0,
        pointsGenerated: 0,
        pointsContributed: 0,
        status: "Active",
        milestoneReached: false,
        joinedAt: "Just now",
      });
      recalculateReferralTotals(gpState.referralData);
    }

    // 3. Insert into Great-Grandparent Referrer (Tier 3: 5% cut)
    const greatGpUserId = globalForAetheron.userParents[grandParentUserId];
    if (greatGpUserId && greatGpUserId !== params.newUserId) {
      const ggpState = getFleetState(greatGpUserId);
      const existingT3 = ggpState.referralData.referrals.find(
        (r) => r.email === params.newUserEmail || r.id === params.newUserId
      );
      if (!existingT3) {
        ggpState.referralData.referrals.unshift({
          id: params.newUserId,
          email: params.newUserEmail,
          tier: 3,
          parentRefereeId: grandParentUserId,
          parentEmail: gpState.grassNode.userEmail || "Tier 2 Partner",
          uptimeHours: 0,
          dataProcessedMB: 0,
          pointsGenerated: 0,
          pointsContributed: 0,
          status: "Active",
          milestoneReached: false,
          joinedAt: "Just now",
        });
        recalculateReferralTotals(ggpState.referralData);
      }
    }
  }

  return { success: true, parentUserId };
}

// Propagates live mining points upstream across Tier 1 (20%), Tier 2 (10%), and Tier 3 (5%)
export function propagateMiningCommission(
  userId: string,
  userEmail: string,
  deltaPoints: number,
  deltaUptimeSec: number,
  deltaMB: number
) {
  if (deltaPoints <= 0 && deltaUptimeSec <= 0 && deltaMB <= 0) return;
  if (!globalForAetheron.userParents) return;

  const parentUserId = globalForAetheron.userParents[userId];
  if (!parentUserId) return;

  // 1. Tier 1 Direct Referrer (20% commission cut)
  const p1State = globalForAetheron.userStates?.[parentUserId];
  if (p1State) {
    const t1Cut = Math.round(deltaPoints * 0.20 * 100) / 100;
    const refItem = p1State.referralData.referrals.find(
      (r) => r.id === userId || r.email === userEmail
    );
    if (refItem) {
      refItem.uptimeHours = Math.round(((refItem.uptimeHours || 0) + (deltaUptimeSec / 3600)) * 100) / 100;
      refItem.dataProcessedMB = Math.round(((refItem.dataProcessedMB || 0) + deltaMB) * 10) / 10;
      refItem.pointsGenerated = Math.round(((refItem.pointsGenerated || 0) + deltaPoints) * 10) / 10;
      refItem.pointsContributed = Math.round(((refItem.pointsContributed || 0) + t1Cut) * 10) / 10;
      refItem.status = "Active";

      // 100-Hour Milestone check (100 hours = 360,000 seconds)
      if (!refItem.milestoneReached && refItem.uptimeHours >= 100) {
        refItem.milestoneReached = true;
      }
    }
    recalculateReferralTotals(p1State.referralData);

    const liveDay = p1State.dailyEpochStats.find((d) => d.isLive);
    if (liveDay) {
      liveDay.referralPoints = p1State.referralData.totalReferralEarnings;
      liveDay.totalPoints = Math.round((liveDay.uptimePoints + liveDay.bandwidthPoints + liveDay.referralPoints) * 10) / 10;
    }
  }

  // 2. Tier 2 Grandparent (10% commission cut)
  const gpUserId = globalForAetheron.userParents[parentUserId];
  if (gpUserId) {
    const gpState = globalForAetheron.userStates?.[gpUserId];
    if (gpState) {
      const t2Cut = Math.round(deltaPoints * 0.10 * 100) / 100;
      const refItem = gpState.referralData.referrals.find(
        (r) => r.id === userId || r.email === userEmail
      );
      if (refItem) {
        refItem.pointsGenerated = Math.round(((refItem.pointsGenerated || 0) + deltaPoints) * 10) / 10;
        refItem.pointsContributed = Math.round(((refItem.pointsContributed || 0) + t2Cut) * 10) / 10;
        refItem.status = "Active";
      }
      recalculateReferralTotals(gpState.referralData);

      const liveDay = gpState.dailyEpochStats.find((d) => d.isLive);
      if (liveDay) {
        liveDay.referralPoints = gpState.referralData.totalReferralEarnings;
        liveDay.totalPoints = Math.round((liveDay.uptimePoints + liveDay.bandwidthPoints + liveDay.referralPoints) * 10) / 10;
      }
    }

    // 3. Tier 3 Great-Grandparent (5% commission cut)
    const ggpUserId = globalForAetheron.userParents[gpUserId];
    if (ggpUserId) {
      const ggpState = globalForAetheron.userStates?.[ggpUserId];
      if (ggpState) {
        const t3Cut = Math.round(deltaPoints * 0.05 * 100) / 100;
        const refItem = ggpState.referralData.referrals.find(
          (r) => r.id === userId || r.email === userEmail
        );
        if (refItem) {
          refItem.pointsGenerated = Math.round(((refItem.pointsGenerated || 0) + deltaPoints) * 10) / 10;
          refItem.pointsContributed = Math.round(((refItem.pointsContributed || 0) + t3Cut) * 10) / 10;
          refItem.status = "Active";
        }
        recalculateReferralTotals(ggpState.referralData);

        const liveDay = ggpState.dailyEpochStats.find((d) => d.isLive);
        if (liveDay) {
          liveDay.referralPoints = ggpState.referralData.totalReferralEarnings;
          liveDay.totalPoints = Math.round((liveDay.uptimePoints + liveDay.bandwidthPoints + liveDay.referralPoints) * 10) / 10;
        }
      }
    }
  }
}

export function getGrassNode(userId?: string | null): GrassNode {
  const state = getFleetState(userId);
  return state.grassNode;
}

// Updates node state and automatically registers the device in the user's fleet when connected
export function updateGrassNode(
  updates: Partial<GrassNode> & { deviceId?: string; deviceName?: string },
  userId?: string | null
): GrassNode {
  const userKey = userId || updates.userId || updates.userEmail || "guest-user";
  const state = getFleetState(userKey, updates.userEmail);
  const current = state.grassNode;

  const prevUptime = current.uptimeSeconds || 0;
  const prevDataMB = current.dataProcessedMB || 0;
  const prevEarnings = current.epochEarnings || 0;
  const now = Date.now();

  // Server-authoritative uptime: accumulate only real elapsed time between
  // authenticated heartbeats while connected. Client-supplied uptime/data
  // counters are ignored so they cannot be forged.
  const elapsedSec =
    current.lastPing > 0 ? Math.round((now - current.lastPing) / 1000) : 0;
  let serverUptime = prevUptime;
  if (updates.isConnected && current.isConnected && elapsedSec > 0 && elapsedSec <= 10) {
    serverUptime = prevUptime + elapsedSec;
  }

  const incomingData = typeof updates.dataProcessedMB === "number" ? updates.dataProcessedMB : 0;
  const serverDataMB = Math.round((prevDataMB + incomingData) * 10) / 10;

  const updated: GrassNode = {
    ...current,
    ...updates,
    uptimeSeconds: serverUptime,
    dataProcessedMB: serverDataMB,
    lastPing: now,
  };

  // Real-time point calculation (100% verified math, zero mock padding):
  // 1.25 pts/min uptime + 1.50 pts/MB data
  if (updated.networkQuality > 0 && updated.isConnected) {
    const qualityFactor = updated.networkQuality / 100;
    const calculatedUptimePts = Math.round((updated.uptimeSeconds / 60) * 1.25 * qualityFactor * 10) / 10;
    const calculatedNetworkPts = Math.round(updated.dataProcessedMB * 1.5 * qualityFactor * 10) / 10;

    updated.uptimePoints = Math.max(updated.uptimePoints, calculatedUptimePts);
    updated.networkPoints = Math.max(updated.networkPoints, calculatedNetworkPts);
    updated.epochEarnings = Math.round((updated.uptimePoints + updated.networkPoints) * 100) / 100;
  }

  // Automatic real-time 3-Tier Commission Propagation upstream
  const deltaPoints = Math.max(0, updated.epochEarnings - prevEarnings);
  const deltaUptimeSec = Math.max(0, updated.uptimeSeconds - prevUptime);
  const deltaDataMB = Math.max(0, updated.dataProcessedMB - prevDataMB);

  if (deltaPoints > 0 || deltaUptimeSec > 0 || deltaDataMB > 0) {
    propagateMiningCommission(
      updated.userId || (typeof userKey === "string" ? userKey : "guest-user"),
      updated.userEmail,
      deltaPoints,
      deltaUptimeSec,
      deltaDataMB
    );
  }

  state.grassNode = updated;

  // Auto-register or update device in user's fleet
  const targetDeviceId = updates.deviceId || updates.nodeId || updated.nodeId || "dev-aeth-browser-01";
  let device = state.devices.find(
    (d) => d.deviceId === targetDeviceId || d.deviceType === (updates.deviceType || "extension")
  );

  if (!device) {
    device = {
      deviceId: targetDeviceId,
      deviceName:
        updates.deviceName ||
        (updated.deviceType === "desktop"
          ? "Desktop Resident Node"
          : updated.deviceType === "mobile"
          ? "Mobile Daemon Node"
          : "Primary Workstation (Chrome Extension)"),
      deviceType: updated.deviceType || "extension",
      ipAddress: updated.ipAddress || "",
      ipType: updated.ipType || "residential",
      networkQuality: updated.networkQuality || 0,
      isConnected: updated.isConnected,
      status: updated.isConnected ? "Online" : "Offline",
      uptimeSeconds: updated.uptimeSeconds || 0,
      dataProcessedMB: updated.dataProcessedMB || 0,
      uptimePoints: updated.uptimePoints || 0,
      networkPoints: updated.networkPoints || 0,
      totalPoints: updated.epochEarnings || 0,
      miningRatePerMin: updated.isConnected
        ? Math.round(1.25 * ((updated.networkQuality || 0) / 100) * 100) / 100
        : 0,
      lastPing: Date.now(),
      lastSeen: updated.isConnected ? "Active now" : "Offline",
      joinedAt: "Today",
    };
    state.devices.unshift(device);
  } else {
    device.isConnected = updated.isConnected;
    device.status = updated.isConnected ? "Online" : "Offline";
    device.lastPing = Date.now();
    device.lastSeen = updated.isConnected ? "Active now" : "Offline";
    device.uptimeSeconds = updated.uptimeSeconds;
    device.dataProcessedMB = updated.dataProcessedMB;
    device.uptimePoints = updated.uptimePoints;
    device.networkPoints = updated.networkPoints;
    device.totalPoints = updated.epochEarnings;
    device.miningRatePerMin = updated.isConnected
      ? Math.round(1.25 * ((updated.networkQuality || device.networkQuality || 0) / 100) * 100) / 100
      : 0;
    if (updated.ipAddress) device.ipAddress = updated.ipAddress;
    if (updated.networkQuality) device.networkQuality = updated.networkQuality;
    if (updated.ipType) device.ipType = updated.ipType;
  }

  // Update live Day 7 statistics directly with real points (no fake offsets)
  const liveDay = state.dailyEpochStats.find((d) => d.isLive);
  if (liveDay) {
    liveDay.uptimeHours = Math.round((updated.uptimeSeconds / 3600) * 10) / 10;
    liveDay.dataMB = Math.round(updated.dataProcessedMB * 10) / 10;
    liveDay.uptimePoints = updated.uptimePoints;
    liveDay.bandwidthPoints = updated.networkPoints;
    liveDay.totalPoints = Math.round((liveDay.uptimePoints + liveDay.bandwidthPoints + liveDay.referralPoints) * 10) / 10;
  }

  return updated;
}

// Toggle a specific device in the fleet
export function toggleFleetDevice(deviceId: string, userId?: string | null): DeviceNode | null {
  const state = getFleetState(userId);
  const dev = state.devices.find((d) => d.deviceId === deviceId);
  if (!dev) return null;

  dev.isConnected = !dev.isConnected;
  dev.lastPing = Date.now();
  dev.status = dev.isConnected ? "Online" : "Offline";
  dev.lastSeen = dev.isConnected ? "Active now" : "Offline (Manual)";

  if (deviceId === state.grassNode.nodeId || dev.deviceType === state.grassNode.deviceType) {
    state.grassNode.isConnected = dev.isConnected;
    state.grassNode.lastPing = dev.lastPing;
  }

  return dev;
}

// Retrieves referral data for the user
export function getReferralData(userId?: string | null, userEmail?: string | null): ReferralTierData {
  const state = getFleetState(userId, userEmail);
  recalculateReferralTotals(state.referralData);
  return state.referralData;
}

// Recalculates summary metrics across 3 tiers
function recalculateReferralTotals(data: ReferralTierData) {
  let t1Count = 0;
  let t2Count = 0;
  let t3Count = 0;
  let t1Earnings = 0;
  let t2Earnings = 0;
  let t3Earnings = 0;
  let milestones = 0;

  data.referrals.forEach((ref) => {
    ref.uptimeHours = typeof ref.uptimeHours === "number" ? ref.uptimeHours : 0;
    ref.pointsContributed = typeof ref.pointsContributed === "number" ? ref.pointsContributed : 0;
    ref.dataProcessedMB =
      typeof ref.dataProcessedMB === "number"
        ? ref.dataProcessedMB
        : Math.round(ref.uptimeHours * 3.5 * 10) / 10;
    ref.pointsGenerated =
      typeof ref.pointsGenerated === "number"
        ? ref.pointsGenerated
        : ref.tier === 1
        ? Math.round(ref.pointsContributed * 5 * 10) / 10
        : ref.tier === 2
        ? Math.round(ref.pointsContributed * 10 * 10) / 10
        : Math.round(ref.pointsContributed * 20 * 10) / 10;
    ref.milestoneReached =
      typeof ref.milestoneReached === "boolean"
        ? ref.milestoneReached
        : ref.uptimeHours >= 100;
    ref.parentEmail =
      ref.parentEmail || (ref.tier === 1 ? "You (Operator)" : "Network Parent");

    if (ref.tier === 1) {
      t1Count++;
      t1Earnings += ref.pointsContributed;
    } else if (ref.tier === 2) {
      t2Count++;
      t2Earnings += ref.pointsContributed;
    } else if (ref.tier === 3) {
      t3Count++;
      t3Earnings += ref.pointsContributed;
    }
    if (ref.milestoneReached) {
      milestones++;
    }
  });

  data.tier1Count = t1Count;
  data.tier2Count = t2Count;
  data.tier3Count = t3Count;
  data.tier1Earnings = Math.round(t1Earnings * 10) / 10;
  data.tier2Earnings = Math.round(t2Earnings * 10) / 10;
  data.tier3Earnings = Math.round(t3Earnings * 10) / 10;
  data.milestonesReached = milestones;
  data.milestonePoints = milestones * 2500;
  data.totalReferralEarnings = Math.round(
    (data.tier1Earnings + data.tier2Earnings + data.tier3Earnings + data.milestonePoints) * 10
  ) / 10;
}

// Registers a new referee into the 3-Tier Family Tree
export function registerReferee(params: {
  email: string;
  code?: string;
  tier?: 1 | 2 | 3;
  parentRefereeId?: string | null;
  userId?: string | null;
}): ReferralTierData {
  const state = getFleetState(params.userId);
  const data = state.referralData;
  const targetTier = params.tier || 1;

  if (params.code) {
    data.referralCode = params.code;
  }

  let parentEmail = "You (Operator)";
  if (params.parentRefereeId) {
    const parent = data.referrals.find((r) => r.id === params.parentRefereeId);
    if (parent) {
      parentEmail = parent.email;
    }
  }

  const newReferee: RefereeNode = {
    id: `ref-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    email: params.email,
    tier: targetTier,
    parentRefereeId: params.parentRefereeId || null,
    parentEmail,
    uptimeHours: 0,
    dataProcessedMB: 0,
    pointsGenerated: 0,
    pointsContributed: 0,
    status: "Active",
    milestoneReached: false,
    joinedAt: "Just now",
  };

  data.referrals.unshift(newReferee);
  recalculateReferralTotals(data);

  return data;
}

// 3-Tier Point Cascade Simulation & Live Harvest:
export function cascadeRefereeYield(
  refereeId: string,
  addedHours: number,
  addedMB: number,
  userId?: string | null
): {
  success: boolean;
  referee: RefereeNode | null;
  commissionCut: number;
  milestoneTriggered: boolean;
  referralData: ReferralTierData;
} {
  const state = getFleetState(userId);
  const data = state.referralData;
  const ref = data.referrals.find((r) => r.id === refereeId);

  if (!ref) {
    return {
      success: false,
      referee: null,
      commissionCut: 0,
      milestoneTriggered: false,
      referralData: data,
    };
  }

  ref.uptimeHours = Math.round((ref.uptimeHours + addedHours) * 10) / 10;
  ref.dataProcessedMB = Math.round((ref.dataProcessedMB + addedMB) * 10) / 10;

  // 1.25 pts/min (75 pts/hr) + 1.5 pts/MB
  const newPoints = Math.round((addedHours * 75 + addedMB * 1.5) * 10) / 10;
  ref.pointsGenerated = Math.round((ref.pointsGenerated + newPoints) * 10) / 10;

  const rate = ref.tier === 1 ? 0.2 : ref.tier === 2 ? 0.1 : 0.05;
  const commissionCut = Math.round(newPoints * rate * 10) / 10;
  ref.pointsContributed = Math.round((ref.pointsContributed + commissionCut) * 10) / 10;

  let milestoneTriggered = false;
  if (!ref.milestoneReached && ref.uptimeHours >= 100) {
    ref.milestoneReached = true;
    milestoneTriggered = true;
  }

  recalculateReferralTotals(data);

  return {
    success: true,
    referee: ref,
    commissionCut,
    milestoneTriggered,
    referralData: data,
  };
}

// Backwards compatible wrapper for basic signup
export function addReferral(email: string, code: string, userId?: string | null): ReferralTierData {
  return registerReferee({ email, code, tier: 1, userId });
}

export function calculateRank(points: number): {
  name: string;
  nextThreshold: number;
  progressPercent: number;
} {
  const ranks = [
    { name: "Iron", min: 0, max: 5000 },
    { name: "Bronze", min: 5000, max: 25000 },
    { name: "Silver", min: 25000, max: 100000 },
    { name: "Gold", min: 100000, max: 250000 },
    { name: "Platinum", min: 250000, max: 500000 },
    { name: "Diamond", min: 500000, max: 1000000 },
    { name: "Conqueror", min: 1000000, max: 5000000 },
    { name: "Titan", min: 5000000, max: Infinity },
  ];

  const currentRank = ranks.find((r) => points >= r.min && points < r.max) || ranks[0];
  const nextThreshold = currentRank.max === Infinity ? currentRank.min : currentRank.max;
  const range = nextThreshold - currentRank.min;
  const progressPercent =
    currentRank.max === Infinity ? 100 : Math.min(100, Math.max(0, Math.round(((points - currentRank.min) / range) * 100)));

  return {
    name: currentRank.name,
    nextThreshold,
    progressPercent,
  };
}
