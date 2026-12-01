"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { 
  Activity, 
  Wifi, 
  HardDrive, 
  Cpu, 
  ShieldCheck, 
  Power, 
  RefreshCw, 
  Award,
  Laptop,
  Monitor,
  Smartphone,
  CheckCircle2,
  Zap,
  Globe,
  BarChart3,
  Calendar,
  Layers,
  TrendingUp,
  Gift,
  ChevronLeft,
  ChevronRight,
  Flame,
  Sparkles,
  Clock,
  Trash2
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { authedFetch } from "@/lib/clientFetch";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { getEpochInfo, getEpochForMonthOffset } from "@/lib/epoch";

interface DailyEpochStat {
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

interface DeviceNode {
  nodeId?: string;
  deviceId: string;
  deviceName: string;
  deviceType: "extension" | "desktop" | "mobile";
  ipAddress: string;
  ipType: "residential" | "datacenter" | "vpn";
  networkQuality: number;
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

interface NodeStatusResponse {
  success: boolean;
  epoch: number;
  epochLabel?: string;
  node: {
    nodeId: string;
    userId: string;
    userEmail: string;
    ipAddress: string;
    ipType: "residential" | "datacenter" | "vpn";
    networkQuality: number;
    isConnected: boolean;
    uptimeSeconds: number;
    dataProcessedMB: number;
    uptimePoints: number;
    networkPoints: number;
    epochEarnings: number;
  };
  fleet: {
    totalDevices: number;
    onlineDevices: number;
    offlineDevices: number;
    devices: DeviceNode[];
  };
  miningRates: {
    baseUptimeRatePerMin: number;
    bandwidthRatePerMB: number;
    qualityFactor: number;
    currentMiningRatePerMin: number;
  };
  epochDailyStats: {
    epochNumber: number;
    currentDay: number;
    totalDays: number;
    cumulativeEpochPoints: number;
    dailyAveragePoints: number;
    bestDay: {
      dayNumber: number;
      date: string;
      totalPoints: number;
    };
    dailyStats: DailyEpochStat[];
  };
  selectedMonth?: {
    offset: number;
    monthKey: string;
    monthName: string;
    epochNumber: number;
    status: "archived" | "active" | "upcoming";
    badge: string;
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
  };
  availableMonths?: Array<{
    offset: number;
    key: string;
    name: string;
    badge: string;
    status: string;
  }>;
  totalPoints: number;
  rank: {
    name: string;
    nextThreshold: number;
    progressPercent: number;
  };
  streak?: {
    days: number;
    multiplier: number;
    lastStreakDate?: string | null;
    lastDailyClaimDate?: string | null;
  };
  dailyClaim?: {
    eligible: boolean;
    alreadyClaimed: boolean;
    todayUptimeMinutes: number;
    requiredMinutes: number;
    rewardPoints: number;
    lastDailyClaimDate: string | null;
  };
  referralSummary: {
    totalReferrals: number;
    totalReferralEarnings: number;
  };
  timestamp: number;
}

export default function DashboardPage() {
  const [data, setData] = useState<NodeStatusResponse | null>(null);
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [activeMetricFilter, setActiveMetricFilter] = useState<"all" | "uptime" | "bandwidth" | "referral">("all");
  const [hoveredDay, setHoveredDay] = useState<DailyEpochStat | null>(null);
  const [selectedMonthOffset, setSelectedMonthOffset] = useState<number>(0);
  const [viewRange, setViewRange] = useState<"7d" | "14d" | "all">("7d");
  const [claiming, setClaiming] = useState(false);
  const [claimFeedback, setClaimFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const handleClaimDailyBonus = async () => {
    if (claiming) return;
    setClaiming(true);
    setClaimFeedback(null);
    try {
      const res = await authedFetch("/api/node/daily-claim", { method: "POST" });
      const result = await res.json();
      if (res.ok && result.success) {
        setClaimFeedback({
          type: "success",
          message: `Claimed +50 Aether Points! New total: ${Number(result.new_total_points).toLocaleString()} pts.`,
        });
        await fetchStatus();
      } else {
        setClaimFeedback({
          type: "error",
          message: result.error || "Unable to claim bonus at this time.",
        });
      }
    } catch (err: any) {
      setClaimFeedback({
        type: "error",
        message: err?.message || "Network error claiming daily bonus.",
      });
    } finally {
      setClaiming(false);
    }
  };

  // Stable ref for the authenticated user to prevent infinite effect triggers
  const userRef = useRef<SupabaseUser | null>(null);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  // Stable status fetcher that doesn't re-instantiate on state updates
  const fetchStatus = useCallback(async (activeUser?: SupabaseUser | null, monthOffset = selectedMonthOffset) => {
    const targetUser = activeUser || userRef.current;
    if (!targetUser) {
      setLoading(false);
      return;
    }

    try {
      const params = `?monthOffset=${monthOffset}`;
      const res = await authedFetch(`/api/node/status${params}`);
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } catch (err: any) {
      console.warn("Node status update paused:", err?.message || err);
    } finally {
      setLoading(false);
    }
  }, [selectedMonthOffset]);

  const handleMonthChange = (newOffset: number) => {
    if (newOffset < -1 || newOffset > 1) return;
    setSelectedMonthOffset(newOffset);
    if (userRef.current) {
      fetchStatus(userRef.current, newOffset);
    }
  };

  useEffect(() => {
    let isMounted = true;

    // 1. Initial Session Check (runs once on mount)
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!isMounted) return;
      const u = session?.user || null;
      setUser(u);
      if (u) {
        fetchStatus(u);
      } else {
        setLoading(false);
      }
    });

    // 2. Auth State Change Listener (only updates if user identity truly changes)
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!isMounted) return;
      const u = session?.user || null;
      if (u?.id !== userRef.current?.id) {
        setUser(u);
        if (u) fetchStatus(u);
        else setLoading(false);
      }
    });

    // 3. Steady 5-second polling, paused while the tab is hidden to avoid
    // wasting API calls and battery. Refreshes immediately on re-focus.
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      if (userRef.current) {
        fetchStatus(userRef.current);
      }
    }, 5000);

    const onVisible = () => {
      if (typeof document !== "undefined" && !document.hidden && userRef.current) {
        fetchStatus(userRef.current);
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      isMounted = false;
      subscription.unsubscribe();
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [fetchStatus]);

  const toggleDevice = async (deviceId: string) => {
    setTogglingId(deviceId);
    try {
      await authedFetch("/api/node/telemetry", {
        method: "POST",
        body: JSON.stringify({ action: "toggle", deviceId }),
      });
      await fetchStatus();
    } catch (err) {
      console.error("Device toggle error:", err);
    } finally {
      setTogglingId(null);
    }
  };

  // Removes an offline device so it no longer counts toward the 3-device limit.
  // Points it already earned stay on the account.
  const removeDevice = async (nodeId: string) => {
    setRemovingId(nodeId);
    try {
      await authedFetch("/api/node/telemetry", {
        method: "POST",
        body: JSON.stringify({ action: "remove", nodeId }),
      });
      await fetchStatus();
    } catch (err) {
      console.error("Device remove error:", err);
    } finally {
      setRemovingId(null);
      setConfirmRemoveId(null);
    }
  };

  const connectThisDevice = async () => {
    setConnecting(true);
    try {
      await authedFetch("/api/node/telemetry", {
        method: "POST",
        body: JSON.stringify({
          nodeId: `node-${user?.id ? user.id.slice(0, 8) : "workstation"}`,
          deviceId: "dev-aeth-browser-01",
          deviceName: "Primary Workstation (Chrome Extension)",
          isConnected: true,
          deviceType: "extension",
        }),
      });
      await fetchStatus();
    } catch (err) {
      console.error("Connect device error:", err);
    } finally {
      setConnecting(false);
    }
  };

  const formatUptime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${h}h ${m}m ${s}s`;
  };

  const isConnected = data?.node?.isConnected ?? false;
  const networkQuality = data?.node?.networkQuality ?? 95;
  const ipType = data?.node?.ipType ?? "residential";
  const devices = data?.fleet?.devices || [];
  const onlineCount = data?.fleet?.onlineDevices ?? (isConnected ? 1 : 0);
  const offlineCount = data?.fleet?.offlineDevices ?? (devices.length - onlineCount);
  const rawDailyStats = data?.epochDailyStats?.dailyStats || [];
  const currentDay = data?.epochDailyStats?.currentDay || new Date().getDate();

  let displayedStats = rawDailyStats;
  if (viewRange === "7d") {
    if (selectedMonthOffset === 0) {
      const startIdx = Math.max(0, currentDay - 7);
      displayedStats = rawDailyStats.slice(startIdx, currentDay);
    } else if (selectedMonthOffset < 0) {
      displayedStats = rawDailyStats.slice(-7);
    } else {
      displayedStats = rawDailyStats.slice(0, 7);
    }
  } else if (viewRange === "14d") {
    if (selectedMonthOffset === 0) {
      const startIdx = Math.max(0, currentDay - 14);
      displayedStats = rawDailyStats.slice(startIdx, currentDay);
    } else if (selectedMonthOffset < 0) {
      displayedStats = rawDailyStats.slice(-14);
    } else {
      displayedStats = rawDailyStats.slice(0, 14);
    }
  }

  const maxDayPoints = Math.max(...displayedStats.map((d) => d.totalPoints), 2800);
  const liveDay = rawDailyStats.find((d) => d.isLive);

  const stats = [
    {
      label: "Total Aether Points",
      value: (data?.totalPoints ?? 0).toLocaleString(),
      icon: Activity,
      trend: isConnected ? `+${data?.miningRates?.currentMiningRatePerMin ?? 1.19}/min` : "Paused",
      color: "text-[#26c764]",
      sub: `Rank: ${data?.rank?.name || "Iron"} (${data?.rank?.progressPercent || 0}%)`,
    },
    {
      label: "Network Quality Score",
      value: `${networkQuality}%`,
      icon: Wifi,
      trend: ipType === "residential" ? "Residential" : "VPN Blocked",
      color: networkQuality > 0 ? "text-emerald-400" : "text-rose-400",
      sub: ipType === "residential" ? "Full Eligibility (1.0x)" : "0% Multiplier (Disable VPN)",
    },
    {
      label: "Bandwidth Shared",
      value: `${(data?.node?.dataProcessedMB ?? 0).toFixed(1)} MB`,
      icon: HardDrive,
      trend: "+1.50 pts/MB",
      color: "text-blue-400",
      sub: `${(data?.node?.networkPoints ?? 0).toFixed(1)} Bandwidth Pts`,
    },
    {
      label: "Device Fleet Status",
      value: `${onlineCount} Online / ${devices.length} Total`,
      icon: Laptop,
      trend: offlineCount > 0 ? `${offlineCount} Offline` : "All Synced",
      color: onlineCount > 0 ? "text-[#26c764]" : "text-amber-400",
      sub: "Multi-device real-time sync",
    },
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Top Banner: Genesis Epoch 1 & Rank Bar */}
      <div className="p-4 rounded-xl bg-[#121814] border border-white/[0.08] flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-[#26c764]">
            <Award size={18} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-medium text-sm text-[#f2f7f4]">Genesis Tier: {data?.rank?.name || "Iron"}</span>
              <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-white/[0.04] text-[#83948a] border border-white/[0.06]">
                {data?.epochLabel || getEpochInfo().epochLabel}
              </span>
            </div>
            <div className="text-xs text-[#83948a] mt-0.5">
              Next Rank: {(data?.rank?.nextThreshold ?? 5000).toLocaleString()} pts ({data?.rank?.progressPercent ?? 0}% completed)
            </div>
            {data?.streak && data.streak.days > 0 && (
              <div className="text-[11px] text-[#83948a] mt-1 flex items-center gap-1.5">
                <Zap size={11} className="text-[#26c764]" />
                <span className="text-[#f2f7f4] font-medium">{data.streak.days}-day streak</span>
                {data.streak.multiplier > 1 && (
                  <span className="text-[#26c764] font-mono">· {data.streak.multiplier.toFixed(1)}x uptime</span>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <button
            onClick={async () => {
              if (!user) return;
              const { data: { session } } = await supabase.auth.getSession();
              const payload = {
                userId: user.id,
                userEmail: user.email,
                referralCode: `AETH-${user.id.slice(0, 6).toUpperCase()}`,
                token: session?.access_token || "",
              };
              localStorage.setItem("aetheron_auth_user", JSON.stringify(payload));
              window.postMessage({ type: "AETHERON_MANUAL_PUSH_SYNC", payload }, "*");
              alert("Session synced to Chrome Extension. Open the extension popup to start the uptime & latency node.");
            }}
            className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.09] border border-white/[0.08] text-[#f2f7f4] text-xs font-medium flex items-center gap-1.5 transition-colors"
            title="Sync this web session to your Aetheron Chrome Extension"
          >
            <Zap size={13} className="text-[#26c764]" />
            <span className="hidden sm:inline">Link Extension</span>
          </button>
          <a
            href="https://chromewebstore.google.com/detail/aetheron-node-%E2%80%94-web-relia/nlgfndfkdlfbbnjgnkhknlondbjkocgm"
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1.5 rounded-lg bg-[#26c764] hover:bg-[#2fe072] text-[#041007] text-xs font-semibold flex items-center gap-1.5 transition-colors"
            title="Get Aetheron Node from the Chrome Web Store"
          >
            <Globe size={13} />
            <span className="hidden sm:inline">Chrome Web Store</span>
          </a>
          <div className="w-full sm:w-44 bg-white/[0.08] h-1.5 rounded-full overflow-hidden">
            <div 
              className="bg-[#26c764] h-full transition-all duration-300" 
              style={{ width: `${data?.rank?.progressPercent ?? 0}%` }} 
            />
          </div>
          <button 
            onClick={() => fetchStatus()} 
            className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] transition-colors"
            title="Refresh Fleet Status"
          >
            <RefreshCw size={13} className={loading ? "animate-spin text-[#26c764]" : "text-[#83948a]"} />
          </button>
        </div>
      </div>

      {/* Daily Uptime Streak & 1-Click Daily Claim Bonus Card */}
      <div className="p-4 sm:p-5 rounded-xl bg-gradient-to-r from-[#121814] via-[#141d17] to-[#121814] border border-white/[0.08] relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-[#26c764]/40 to-transparent" />
        
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#26c764]/10 border border-[#26c764]/25 flex items-center justify-center text-[#26c764] flex-shrink-0">
              <Flame size={20} className="text-[#26c764]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-sm text-[#f2f7f4]">
                  {data?.streak?.days ? `${data.streak.days}-Day Active Streak` : "Daily Uptime Streak"}
                </span>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#26c764]/10 text-[#26c764] border border-[#26c764]/20 font-semibold">
                  {data?.streak?.multiplier ? `${data.streak.multiplier.toFixed(2)}x Multiplier` : "1.00x Boost"}
                </span>
                <span className="text-[11px] text-[#83948a] font-medium">
                  • +50 pts Daily Reward
                </span>
              </div>
              <p className="text-xs text-[#83948a] mt-1">
                Log at least 30 minutes of verified node uptime today to increase your streak multiplier and claim your daily reward.
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3 lg:gap-4 flex-shrink-0">
            {/* Uptime Goal Progress Indicator */}
            <div className="bg-black/40 border border-white/[0.06] rounded-lg px-3.5 py-2 min-w-[170px]">
              <div className="flex items-center justify-between text-[11px] mb-1.5">
                <span className="text-[#83948a]">Daily Node Goal</span>
                <span className="font-mono text-[#f2f7f4] font-medium">
                  {Math.min(30, data?.dailyClaim?.todayUptimeMinutes ?? 0)} / 30m
                </span>
              </div>
              <div className="w-full bg-white/[0.08] h-1.5 rounded-full overflow-hidden">
                <div
                  className="bg-[#26c764] h-full transition-all duration-300"
                  style={{
                    width: `${Math.min(100, Math.round(((data?.dailyClaim?.todayUptimeMinutes ?? 0) / 30) * 100))}%`,
                  }}
                />
              </div>
            </div>

            {/* 1-Click Claim Action Button */}
            <button
              onClick={handleClaimDailyBonus}
              disabled={claiming || !data?.dailyClaim?.eligible}
              className={`px-4 py-2.5 rounded-xl font-medium text-xs flex items-center justify-center gap-2 transition-all ${
                data?.dailyClaim?.alreadyClaimed
                  ? "bg-white/[0.04] text-[#83948a] border border-white/[0.08] cursor-default"
                  : data?.dailyClaim?.eligible
                  ? "bg-[#26c764] hover:bg-[#20b358] text-[#041007] font-semibold shadow-md active:scale-95 cursor-pointer"
                  : "bg-white/[0.05] text-[#83948a] border border-white/[0.08] cursor-not-allowed opacity-60"
              }`}
            >
              {data?.dailyClaim?.alreadyClaimed ? (
                <>
                  <CheckCircle2 size={14} className="text-[#26c764]" />
                  <span>Claimed Today (+50 pts)</span>
                </>
              ) : claiming ? (
                <>
                  <RefreshCw size={14} className="animate-spin text-[#041007]" />
                  <span>Claiming...</span>
                </>
              ) : data?.dailyClaim?.eligible ? (
                <>
                  <Sparkles size={14} className="text-[#041007]" />
                  <span>Claim Daily Bonus (+50 pts)</span>
                </>
              ) : (
                <>
                  <Clock size={14} />
                  <span>
                    Need {Math.max(0, 30 - (data?.dailyClaim?.todayUptimeMinutes ?? 0))}m more
                  </span>
                </>
              )}
            </button>
          </div>
        </div>

        {claimFeedback && (
          <div
            className={`mt-3 p-2.5 rounded-lg text-xs flex items-center justify-between border ${
              claimFeedback.type === "success"
                ? "bg-[#26c764]/10 border-[#26c764]/30 text-[#26c764]"
                : "bg-red-500/10 border-red-500/30 text-red-400"
            }`}
          >
            <span>{claimFeedback.message}</span>
            <button
              onClick={() => setClaimFeedback(null)}
              className="text-[11px] underline opacity-80 hover:opacity-100 ml-2 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat, i) => {
          const Icon = stat.icon;
          return (
            <div
              key={i}
              className="p-4 rounded-xl bg-[#121814] border border-white/[0.08] flex flex-col justify-between"
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-medium text-[#83948a]">{stat.label}</span>
                <div className="p-1.5 rounded-md bg-white/[0.04] text-[#83948a]">
                  <Icon size={15} className={stat.color} />
                </div>
              </div>
              <div>
                <div className="flex items-baseline gap-2">
                  <span className="text-xl font-medium tracking-tight font-mono text-[#f2f7f4] tabular-nums">{stat.value}</span>
                  <span className="text-xs font-medium text-[#26c764] font-mono">
                    {stat.trend}
                  </span>
                </div>
                <span className="text-[11px] text-[#83948a] mt-1 block">{stat.sub}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Multi-Month Epoch Daily Statistics Graph Card */}
      <div className="p-5 rounded-xl bg-[#121814] border border-white/[0.08] space-y-5">
        {/* Graph Header: Title + Month Selector + View Range + Metric Filters */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-white/[0.06]">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 size={16} className="text-[#26c764]" />
              <h3 className="text-sm font-medium text-[#f2f7f4]">
                {data?.selectedMonth?.badge || `${getEpochForMonthOffset(selectedMonthOffset).epochLabel} Daily Statistics`}
              </h3>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-white/[0.04] border border-white/[0.06] text-[#83948a]">
                {selectedMonthOffset === 0
                  ? `Day ${data?.selectedMonth?.currentDay || getEpochInfo().currentDayOfEpoch} of ${data?.selectedMonth?.totalDays || getEpochInfo().daysInEpoch}`
                  : selectedMonthOffset < 0
                  ? "Snapshot Finalized"
                  : `Starts ${getEpochForMonthOffset(selectedMonthOffset).monthShort} 1, ${getEpochForMonthOffset(selectedMonthOffset).startOfEpoch.getUTCFullYear()}`}
              </span>
            </div>
            <p className="text-xs text-[#83948a] mt-0.5">
              {selectedMonthOffset === 0
                ? "Verified daily point harvests across Uptime, Bandwidth, and Referral tiers."
                : selectedMonthOffset < 0
                ? "Concluded closed epoch ledger archive."
                : `Projected allocations and 2.0x multiplier roadmap for ${getEpochForMonthOffset(selectedMonthOffset).epochLabel}.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Month Switcher */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0e1310] border border-white/[0.06] text-xs">
              <button
                onClick={() => handleMonthChange(selectedMonthOffset - 1)}
                disabled={selectedMonthOffset <= -1}
                className="p-1 rounded text-[#83948a] hover:text-white disabled:opacity-30 disabled:hover:text-[#83948a] transition-colors"
                title="Previous Month"
              >
                <ChevronLeft size={13} />
              </button>

              {[-1, 0, 1].map((offset) => {
                const info = getEpochForMonthOffset(offset);
                return {
                  offset,
                  label: `${info.monthShort} ${info.startOfEpoch.getUTCFullYear()}`,
                  badge: info.status === "active" ? "Live" : info.status === "archived" ? "Archive" : "Upcoming",
                };
              }).map((m) => (
                <button
                  key={m.offset}
                  onClick={() => handleMonthChange(m.offset)}
                  className={`px-2 py-0.5 rounded text-xs font-medium transition-colors flex items-center gap-1.5 ${
                    selectedMonthOffset === m.offset
                      ? "bg-white/[0.08] text-[#f2f7f4] border border-white/[0.08]"
                      : "text-[#83948a] hover:text-[#f2f7f4]"
                  }`}
                >
                  <span>{m.label}</span>
                  {m.offset === 0 && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#26c764]" />
                  )}
                </button>
              ))}

              <button
                onClick={() => handleMonthChange(selectedMonthOffset + 1)}
                disabled={selectedMonthOffset >= 1}
                className="p-1 rounded text-[#83948a] hover:text-white disabled:opacity-30 disabled:hover:text-[#83948a] transition-colors"
                title="Next Month"
              >
                <ChevronRight size={13} />
              </button>
            </div>

            {/* View Range Toggle */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0e1310] border border-white/[0.06] text-xs">
              {[
                { id: "7d", label: "7 Days" },
                { id: "14d", label: "14 Days" },
                { id: "all", label: "Full Month" },
              ].map((v) => (
                <button
                  key={v.id}
                  onClick={() => setViewRange(v.id as any)}
                  className={`px-2 py-0.5 rounded text-xs font-medium transition-colors ${
                    viewRange === v.id
                      ? "bg-white/[0.08] text-[#f2f7f4]"
                      : "text-[#83948a] hover:text-[#f2f7f4]"
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>

            {/* Metric Filter Tabs */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0e1310] border border-white/[0.06] text-xs">
              {[
                { id: "all", label: "All" },
                { id: "uptime", label: "Uptime" },
                { id: "bandwidth", label: "Bandwidth" },
                { id: "referral", label: "Referrals" },
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setActiveMetricFilter(f.id as any)}
                  className={`px-2 py-0.5 rounded text-xs font-medium transition-colors ${
                    activeMetricFilter === f.id
                      ? "bg-white/[0.08] text-[#f2f7f4]"
                      : "text-[#83948a] hover:text-[#f2f7f4]"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Daily Stats Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3 rounded-lg bg-[#0e1310] border border-white/[0.05] space-y-0.5">
            <span className="text-[11px] text-[#83948a]">
              {selectedMonthOffset === 0
                ? `${getEpochInfo().epochLabel} Cumulative`
                : `${getEpochForMonthOffset(selectedMonthOffset).epochLabel} ${selectedMonthOffset < 0 ? "Cumulative" : "Projected"}`}
            </span>
            <div className="text-sm font-medium font-mono text-[#f2f7f4] tabular-nums">
              {(data?.epochDailyStats?.cumulativeEpochPoints || 0).toLocaleString()} pts
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[#0e1310] border border-white/[0.05] space-y-0.5">
            <span className="text-[11px] text-[#83948a]">Daily Average</span>
            <div className="text-sm font-medium font-mono text-[#26c764] tabular-nums">
              ~{(data?.epochDailyStats?.dailyAveragePoints || 0).toLocaleString()} pts / day
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[#0e1310] border border-white/[0.05] space-y-0.5">
            <span className="text-[11px] text-[#83948a]">Best Day Peak</span>
            <div className="text-sm font-medium font-mono text-[#f2f7f4] tabular-nums">
              +{(data?.epochDailyStats?.bestDay?.totalPoints || 0).toFixed(0)} pts ({data?.epochDailyStats?.bestDay?.date || "—"})
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[#0e1310] border border-white/[0.05] space-y-0.5">
            <span className="text-[11px] text-[#83948a]">
              {selectedMonthOffset === 0 ? "Active Day" : selectedMonthOffset < 0 ? "Epoch 0 Status" : "Launch Target"}
            </span>
            <div className="text-sm font-medium font-mono text-emerald-400 tabular-nums">
              {selectedMonthOffset === 0 
                ? `+${(liveDay?.totalPoints ?? 0).toFixed(1)} pts (Live)`
                : selectedMonthOffset < 0
                ? `${getEpochForMonthOffset(selectedMonthOffset).daysInEpoch} Days Verified`
                : `Starts ${getEpochForMonthOffset(selectedMonthOffset).monthShort} 1 (2.0x)`}
            </div>
          </div>
        </div>

        {/* Interactive Visual Daily Graph */}
        <div className="pt-2">
          <div className="overflow-x-auto pb-1">
            <div className="h-48 min-w-[320px] w-full flex items-end justify-between gap-1.5 sm:gap-3 border-b border-white/[0.06] pb-2 px-1 relative">
              {displayedStats.map((day) => {
                const displayVal =
                  activeMetricFilter === "uptime"
                    ? day.uptimePoints
                    : activeMetricFilter === "bandwidth"
                    ? day.bandwidthPoints
                    : activeMetricFilter === "referral"
                    ? day.referralPoints
                    : day.totalPoints;

                const heightPercent = Math.max(10, Math.min(100, (displayVal / maxDayPoints) * 100));
                const isToday = !!day.isLive;

                return (
                  <div
                    key={day.dayNumber}
                    className="flex-1 h-full flex flex-col justify-end items-center group relative cursor-pointer"
                    onMouseEnter={() => setHoveredDay(day)}
                    onMouseLeave={() => setHoveredDay(null)}
                  >
                    {/* Hover Tooltip */}
                    {hoveredDay?.dayNumber === day.dayNumber && (
                      <div className="absolute -top-24 left-1/2 -translate-x-1/2 z-30 p-2.5 rounded-lg bg-[#0e1310] border border-white/[0.12] text-xs pointer-events-none whitespace-nowrap space-y-1">
                        <div className="font-medium text-white flex items-center justify-between gap-3">
                          <span className="flex items-center gap-1.5">
                            {day.date} (Day {day.dayNumber})
                            {day.isLive && <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-500/20 text-[#26c764]">LIVE</span>}
                            {day.isUpcoming && <span className="text-[9px] px-1.5 py-0.2 rounded bg-white/10 text-[#83948a]">Upcoming</span>}
                          </span>
                          <span className="text-[#26c764] font-mono tabular-nums">+{day.totalPoints.toFixed(1)} pts</span>
                        </div>
                        <div className="text-[11px] text-[#83948a] space-y-0.5 font-mono tabular-nums">
                          <div>Uptime: {day.uptimePoints.toFixed(1)} pts ({day.uptimeHours}h)</div>
                          <div>Bandwidth: {day.bandwidthPoints.toFixed(1)} pts ({day.dataMB.toFixed(1)} MB)</div>
                          <div>Referrals: +{day.referralPoints.toFixed(1)} pts</div>
                        </div>
                      </div>
                    )}

                    {/* Daily Bar */}
                    <div
                      className={`w-full max-w-[42px] rounded-t transition-all relative overflow-hidden ${
                        isToday
                          ? "bg-[#26c764]"
                          : day.isUpcoming
                          ? "bg-white/[0.04] border-t border-dashed border-white/[0.15]"
                          : "bg-white/[0.08] hover:bg-white/[0.14]"
                      }`}
                      style={{ height: `${heightPercent}%` }}
                    >
                      {activeMetricFilter === "all" && day.totalPoints > 0 && (
                        <div className="absolute inset-0 flex flex-col justify-end pointer-events-none">
                          <div
                            className="bg-emerald-400/30 w-full"
                            style={{ height: `${(day.referralPoints / day.totalPoints) * 100}%` }}
                          />
                          <div
                            className="bg-blue-400/20 w-full"
                            style={{ height: `${(day.bandwidthPoints / day.totalPoints) * 100}%` }}
                          />
                        </div>
                      )}
                    </div>

                    {/* Day Label */}
                    <div className="mt-2 text-center">
                      <span className={`text-[11px] font-mono block ${isToday ? "text-[#26c764] font-medium" : day.isUpcoming ? "text-[#54645b]" : "text-[#83948a]"}`}>
                        {day.date}
                      </span>
                      {isToday && (
                        <span className="w-1.5 h-1.5 rounded-full bg-[#26c764] mx-auto mt-1 block" />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Graph Legend & Status */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 text-xs text-[#83948a]">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-sm bg-[#26c764]" />
                Uptime (1.25/m)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-sm bg-blue-400/30" />
                Bandwidth (+1.50/MB)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-sm bg-emerald-400/30" />
                Referrals (20%/10%/5%)
              </span>
            </div>
            <span className="font-mono text-[11px]">Hover over bar to view breakdown</span>
          </div>
        </div>
      </div>

      {/* Dual-Metric Node Telemetry Engine Card */}
      <div className="p-5 rounded-xl bg-[#121814] border border-white/[0.08] space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-3 border-b border-white/[0.06]">
          <div>
            <div className="flex items-center gap-2">
              <Zap size={15} className="text-[#26c764]" />
              <h3 className="text-sm font-medium text-[#f2f7f4]">Node Telemetry Engine</h3>
              <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-white/[0.04] text-[#83948a] border border-white/[0.06]">
                {data?.epochLabel || getEpochInfo().epochLabel}
              </span>
            </div>
            <p className="text-xs text-[#83948a] mt-0.5">
              Continuous uptime duration combined with measured public-endpoint latency and stability.
            </p>
          </div>
          <div className="flex items-center gap-2 bg-[#0e1310] px-3 py-1.5 rounded-lg border border-white/[0.06] text-xs font-mono">
            <span className="text-[#83948a]">Uptime Rate:</span>
            <span className="font-medium text-[#26c764] tabular-nums">
              {isConnected ? `+${data?.miningRates?.currentMiningRatePerMin ?? 1.19} pts/min` : "Paused"}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-lg bg-[#0e1310] border border-white/[0.05] space-y-1">
            <div className="flex justify-between items-center text-xs">
              <span className="font-medium text-[#f2f7f4] flex items-center gap-1.5">
                <Cpu size={13} className="text-[#26c764]" /> 1. Uptime Base
              </span>
              <span className="font-mono text-[#26c764] font-medium">1.25 pts/min</span>
            </div>
            <p className="text-[11px] text-[#83948a]">
              0.0208 pts/sec online. Current: <strong className="text-[#f2f7f4] font-mono tabular-nums">{(data?.node?.uptimePoints ?? 0).toFixed(1)} pts</strong>
            </p>
          </div>

          <div className="p-3.5 rounded-lg bg-[#0e1310] border border-white/[0.05] space-y-1">
            <div className="flex justify-between items-center text-xs">
              <span className="font-medium text-[#f2f7f4] flex items-center gap-1.5">
                <HardDrive size={13} className="text-blue-400" /> 2. Network Throughput
              </span>
              <span className="font-mono text-blue-400 font-medium">+1.50 pts/MB</span>
            </div>
            <p className="text-[11px] text-[#83948a]">
              Verified bandwidth sharing: <strong className="text-[#f2f7f4] font-mono tabular-nums">{(data?.node?.networkPoints ?? 0).toFixed(1)} pts</strong>
            </p>
          </div>

          <div className="p-3.5 rounded-lg bg-[#0e1310] border border-white/[0.05] space-y-1">
            <div className="flex justify-between items-center text-xs">
              <span className="font-medium text-[#f2f7f4] flex items-center gap-1.5">
                <ShieldCheck size={13} className="text-emerald-400" /> 3. Quality Multiplier
              </span>
              <span className="font-mono text-emerald-400 font-medium">{networkQuality}% Factor</span>
            </div>
            <p className="text-[11px] text-[#83948a]">
              Residential broadband: <strong className="text-[#f2f7f4] font-mono tabular-nums">{(networkQuality / 100).toFixed(2)}x</strong> multiplier.
            </p>
          </div>
        </div>
      </div>

      {/* Connected Device Fleet Section */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-medium text-[#f2f7f4]">Connected Device Fleet</h3>
              <span className="text-xs px-2 py-0.5 rounded bg-white/[0.04] border border-white/[0.06] text-[#83948a] font-mono">
                {devices.length} Registered
              </span>
            </div>
            <p className="text-xs text-[#83948a]">
              Active hardware nodes routing verified network bandwidth.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              {onlineCount} Online
            </span>
            <span className="text-xs flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/[0.04] text-[#83948a] border border-white/[0.06] font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-neutral-600" />
              {offlineCount} Offline
            </span>
          </div>
        </div>

        {/* Fleet Grid / Empty State */}
        {devices.length === 0 ? (
          <div className="p-8 rounded-xl bg-[#121814] border border-white/[0.08] text-center space-y-3">
            <div className="w-10 h-10 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center mx-auto text-[#26c764]">
              <Laptop size={20} />
            </div>
            <h4 className="text-sm font-medium text-[#f2f7f4]">No Connected Devices</h4>
            <p className="text-xs text-[#83948a] max-w-md mx-auto leading-relaxed">
              Launch the Aetheron Chrome Extension or click below to connect this browser workstation and begin earning points.
            </p>
            <div className="pt-2">
              <button
                onClick={connectThisDevice}
                disabled={connecting}
                className="px-4 py-2 rounded-lg bg-[#26c764] hover:bg-[#2fe072] text-[#041007] font-semibold text-xs inline-flex items-center gap-2 transition-colors disabled:opacity-50"
              >
                <Power size={13} />
                {connecting ? "Connecting..." : "Connect This Workstation"}
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {devices.map((device) => {
              const isOnline = device.status === "Online";
              const DeviceIcon = 
                device.deviceType === "mobile" ? Smartphone :
                device.deviceType === "desktop" ? Monitor : Laptop;

              return (
                <div
                  key={device.deviceId}
                  className={`p-4 rounded-xl border transition-colors flex flex-col justify-between ${
                    isOnline 
                      ? "bg-[#121814] border-white/[0.12]" 
                      : "bg-[#0d120f] border-white/[0.05] opacity-80 hover:opacity-100"
                  }`}
                >
                  <div>
                    {/* Top Bar: Icon, Device Name, Online Badge */}
                    <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/[0.06]">
                      <div className="flex items-center gap-2.5">
                        <div className={`p-1.5 rounded-md border ${
                          isOnline 
                            ? "bg-white/[0.04] border-white/[0.08] text-[#26c764]" 
                            : "bg-white/[0.04] border-white/[0.08] text-[#83948a]"
                        }`}>
                          <DeviceIcon size={16} />
                        </div>
                        <div>
                          <h4 className="font-medium text-xs text-[#f2f7f4] line-clamp-1" title={device.deviceName}>
                            {device.deviceName}
                          </h4>
                          <span className="text-[10px] font-mono text-[#83948a]">
                            {device.deviceId}
                          </span>
                        </div>
                      </div>
                      
                      <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full flex items-center gap-1 border ${
                        isOnline 
                          ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" 
                          : "bg-white/[0.04] text-[#83948a] border-white/[0.06]"
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? "bg-emerald-400" : "bg-neutral-600"}`} />
                        {device.status}
                      </span>
                    </div>

                    {/* Device Metrics List */}
                    <div className="py-3 space-y-2 text-xs">
                      <div className="flex justify-between items-center">
                        <span className="text-[#83948a] flex items-center gap-1.5">
                          <Globe size={12} /> IP Address
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[#f2f7f4]">{device.ipAddress}</span>
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-white/[0.04] text-[#83948a] border border-white/[0.06]">
                            {device.ipType}
                          </span>
                        </div>
                      </div>

                      <div className="flex justify-between items-center">
                        <span className="text-[#83948a] flex items-center gap-1.5">
                          <Wifi size={12} /> Quality
                        </span>
                        <span className={`font-mono tabular-nums ${device.networkQuality >= 80 ? "text-[#26c764]" : "text-amber-400"}`}>
                          {device.networkQuality}%
                        </span>
                      </div>

                      <div className="flex justify-between items-center">
                        <span className="text-[#83948a] flex items-center gap-1.5">
                          <Cpu size={12} /> Active Uptime
                        </span>
                        <span className="font-mono text-[#f2f7f4] tabular-nums">
                          {formatUptime(device.uptimeSeconds)}
                        </span>
                      </div>

                      <div className="flex justify-between items-center">
                        <span className="text-[#83948a] flex items-center gap-1.5">
                          <HardDrive size={12} /> Data Shared
                        </span>
                        <span className="font-mono text-[#f2f7f4] tabular-nums">
                          {device.dataProcessedMB.toFixed(1)} MB
                        </span>
                      </div>

                      <div className="flex justify-between items-center pt-2 border-t border-white/[0.06]">
                        <span className="text-[#83948a]">Yield</span>
                        <span className="text-xs font-mono font-medium text-[#26c764] tabular-nums">
                          +{device.totalPoints.toFixed(1)} pts
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Device Connect / Disconnect Action */}
                  <div className="pt-3 border-t border-white/[0.06]">
                    <button
                      onClick={() => toggleDevice(device.deviceId)}
                      disabled={togglingId === device.deviceId}
                      className={`w-full py-1.5 px-3 rounded-lg font-medium text-xs flex items-center justify-center gap-1.5 transition-colors ${
                        isOnline
                          ? "bg-red-500/10 text-red-400 border border-red-500/20 hover:bg-red-500/20"
                          : "bg-[#26c764] text-[#041007] hover:bg-[#2fe072]"
                      }`}
                    >
                      <Power size={12} />
                      {togglingId === device.deviceId 
                        ? "Syncing..." 
                        : isOnline 
                          ? "Pause Node" 
                          : "Connect Node"}
                    </button>
                    <p className="text-[10px] text-center text-[#83948a] mt-1.5">
                      {isOnline ? "Active" : `Last seen: ${device.lastSeen}`}
                    </p>
                    {!isOnline && device.nodeId && (
                      <button
                        onClick={() =>
                          confirmRemoveId === device.nodeId
                            ? removeDevice(device.nodeId!)
                            : setConfirmRemoveId(device.nodeId!)
                        }
                        onBlur={() => setConfirmRemoveId((id) => (id === device.nodeId ? null : id))}
                        disabled={removingId === device.nodeId}
                        className="mt-2 w-full py-1 px-3 rounded-lg text-[11px] text-[#83948a] hover:text-red-400 hover:bg-red-500/10 flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        <Trash2 size={11} />
                        {removingId === device.nodeId
                          ? "Removing..."
                          : confirmRemoveId === device.nodeId
                            ? "Click again to remove"
                            : "Remove device"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
