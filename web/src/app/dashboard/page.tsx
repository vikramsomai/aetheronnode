"use client";

import { useState, useEffect, useCallback } from "react";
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
  Gift
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { User as SupabaseUser } from "@supabase/supabase-js";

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
}

interface DeviceNode {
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
  totalPoints: number;
  rank: {
    name: string;
    nextThreshold: number;
    progressPercent: number;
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
  const [activeMetricFilter, setActiveMetricFilter] = useState<"all" | "uptime" | "bandwidth" | "referral">("all");
  const [hoveredDay, setHoveredDay] = useState<DailyEpochStat | null>(null);

  const fetchStatus = useCallback(async (activeUser?: SupabaseUser | null) => {
    const currentUser = activeUser !== undefined ? activeUser : user;
    if (!currentUser) {
      setLoading(false);
      return;
    }

    try {
      const params = `?userId=${currentUser.id}&userEmail=${encodeURIComponent(currentUser.email || "")}`;
      const res = await fetch(`/api/node/status${params}`);
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } catch (err: any) {
      console.warn("Node status update paused:", err?.message || err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    let isMounted = true;

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!isMounted) return;
      const u = session?.user || null;
      setUser(u);
      if (u) fetchStatus(u);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!isMounted) return;
      const u = session?.user || null;
      setUser(u);
      if (u) fetchStatus(u);
    });

    const interval = setInterval(() => {
      if (user) {
        fetchStatus(user);
      }
    }, 3000);

    return () => {
      isMounted = false;
      subscription.unsubscribe();
      clearInterval(interval);
    };
  }, [fetchStatus, user]);

  const toggleDevice = async (deviceId: string) => {
    setTogglingId(deviceId);
    try {
      await fetch("/api/node/telemetry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle", deviceId, userId: user?.id, userEmail: user?.email }),
      });
      await fetchStatus();
    } catch (err) {
      console.error("Device toggle error:", err);
    } finally {
      setTogglingId(null);
    }
  };

  const connectThisDevice = async () => {
    setConnecting(true);
    try {
      await fetch("/api/node/telemetry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user?.id || "user-direct",
          userEmail: user?.email || "operator@aetheronnode.com",
          nodeId: `node-${user?.id ? user.id.slice(0, 8) : "workstation"}`,
          deviceId: "dev-aeth-browser-01",
          deviceName: "Primary Workstation (Chrome Extension)",
          ipAddress: "192.168.1.166",
          ipType: "residential",
          networkQuality: 98,
          isConnected: true,
          uptimeSeconds: 60,
          dataProcessedMB: 5.0,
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
  const dailyStats = data?.epochDailyStats?.dailyStats || [];
  const maxDayPoints = Math.max(...dailyStats.map((d) => d.totalPoints), 2800);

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
      <div className="p-5 rounded-2xl bg-[#111613] border border-white/[0.08] flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-[#26c764]">
            <Award size={22} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-white">Genesis Tier: {data?.rank?.name || "Iron"}</span>
              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-white/5 text-[#26c764] border border-white/10 font-mono">
                Epoch 1
              </span>
            </div>
            <div className="text-xs text-[#849389] mt-0.5">
              Next Rank: {(data?.rank?.nextThreshold ?? 5000).toLocaleString()} pts ({data?.rank?.progressPercent ?? 0}% completed)
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <button
            onClick={() => {
              if (!user) return;
              const payload = {
                userId: user.id,
                userEmail: user.email,
                referralCode: `AETH-${user.id.slice(0, 6).toUpperCase()}`,
                token: "",
              };
              localStorage.setItem("aetheron_auth_user", JSON.stringify(payload));
              window.postMessage({ type: "AETHERON_MANUAL_PUSH_SYNC", payload }, "*");
              alert("⚡ Session synced to Chrome Extension! Open the extension popup to start mining.");
            }}
            className="px-3 py-1.5 rounded-lg bg-[#26c764]/10 hover:bg-[#26c764]/20 border border-[#26c764]/30 text-[#26c764] text-xs font-semibold flex items-center gap-1.5 transition-colors"
            title="Sync this web session to your Aetheron Chrome Extension"
          >
            <Zap size={13} />
            <span className="hidden sm:inline">Link Extension</span>
          </button>
          <div className="w-full sm:w-48 bg-white/10 h-2 rounded-full overflow-hidden">
            <div 
              className="bg-[#26c764] h-full transition-all duration-500" 
              style={{ width: `${data?.rank?.progressPercent ?? 0}%` }} 
            />
          </div>
          <button 
            onClick={() => fetchStatus()} 
            className="p-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 transition-colors"
            title="Refresh Fleet Status"
          >
            <RefreshCw size={14} className={loading ? "animate-spin text-[#26c764]" : "text-[#849389]"} />
          </button>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat, i) => {
          const Icon = stat.icon;
          return (
            <div
              key={i}
              className="p-5 rounded-2xl bg-[#111613] border border-white/[0.08] flex flex-col justify-between"
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-medium text-[#849389]">{stat.label}</span>
                <div className="p-1.5 rounded-lg bg-white/5 text-[#849389]">
                  <Icon size={16} className={stat.color} />
                </div>
              </div>
              <div>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-bold tracking-tight font-mono text-white">{stat.value}</span>
                  <span className="text-xs font-medium text-[#26c764] font-mono">
                    {stat.trend}
                  </span>
                </div>
                <span className="text-[11px] text-[#849389] mt-1 block">{stat.sub}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Epoch 1 Daily Statistics Graph Card */}
      <div className="p-6 rounded-2xl bg-[#111613] border border-white/[0.08] space-y-6">
        {/* Graph Header with Context & Filters */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
          <div>
            <div className="flex items-center gap-2">
              <BarChart3 size={18} className="text-[#26c764]" />
              <h3 className="text-base font-bold text-white">Epoch 1 Daily Statistics & Mining History</h3>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[#849389]">
                Day {data?.epochDailyStats?.currentDay || 7} of {data?.epochDailyStats?.totalDays || 30}
              </span>
            </div>
            <p className="text-xs text-[#849389] mt-1">
              Verifiable daily point harvests across Uptime, Bandwidth, and Referral tiers.
            </p>
          </div>

          {/* Metric Filter Tabs */}
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-black/40 border border-white/[0.08] text-xs">
            {[
              { id: "all", label: "Total Yield" },
              { id: "uptime", label: "Uptime" },
              { id: "bandwidth", label: "Bandwidth" },
              { id: "referral", label: "Referrals" },
            ].map((f) => (
              <button
                key={f.id}
                onClick={() => setActiveMetricFilter(f.id as any)}
                className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                  activeMetricFilter === f.id
                    ? "bg-[#26c764] text-[#041007] font-semibold"
                    : "text-[#849389] hover:text-white"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Daily Stats Summary Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3 rounded-xl bg-black/30 border border-white/5 space-y-0.5">
            <span className="text-[11px] text-[#849389]">Epoch Cumulative</span>
            <div className="text-base font-bold font-mono text-white">
              {(data?.epochDailyStats?.cumulativeEpochPoints || 13144).toLocaleString()} pts
            </div>
          </div>
          <div className="p-3 rounded-xl bg-black/30 border border-white/5 space-y-0.5">
            <span className="text-[11px] text-[#849389]">Daily Average</span>
            <div className="text-base font-bold font-mono text-[#26c764]">
              ~{(data?.epochDailyStats?.dailyAveragePoints || 1878).toLocaleString()} pts / day
            </div>
          </div>
          <div className="p-3 rounded-xl bg-black/30 border border-white/5 space-y-0.5">
            <span className="text-[11px] text-[#849389]">Best Day Peak</span>
            <div className="text-base font-bold font-mono text-white">
              +{data?.epochDailyStats?.bestDay?.totalPoints?.toFixed(0) || "2,621"} pts (Day {data?.epochDailyStats?.bestDay?.dayNumber || 6})
            </div>
          </div>
          <div className="p-3 rounded-xl bg-black/30 border border-white/5 space-y-0.5">
            <span className="text-[11px] text-[#849389]">Active Day 7</span>
            <div className="text-base font-bold font-mono text-emerald-400">
              +{dailyStats.find((d) => d.isLive)?.totalPoints.toFixed(1) || "722.6"} pts (Live)
            </div>
          </div>
        </div>

        {/* Interactive Visual Daily Graph */}
        <div className="pt-2">
          <div className="h-56 w-full flex items-end justify-between gap-2 sm:gap-4 border-b border-white/[0.08] pb-2 px-2 relative">
            {dailyStats.map((day) => {
              // Calculate values based on filter
              const displayVal =
                activeMetricFilter === "uptime"
                  ? day.uptimePoints
                  : activeMetricFilter === "bandwidth"
                  ? day.bandwidthPoints
                  : activeMetricFilter === "referral"
                  ? day.referralPoints
                  : day.totalPoints;

              const heightPercent = Math.max(12, Math.min(100, (displayVal / maxDayPoints) * 100));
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
                    <div className="absolute -top-24 left-1/2 -translate-x-1/2 z-30 p-2.5 rounded-xl bg-black/90 border border-white/20 text-xs shadow-xl pointer-events-none whitespace-nowrap space-y-1">
                      <div className="font-bold text-white flex items-center justify-between gap-3">
                        <span>{day.date} (Day {day.dayNumber})</span>
                        <span className="text-[#26c764] font-mono font-bold">+{day.totalPoints.toFixed(1)} pts</span>
                      </div>
                      <div className="text-[11px] text-[#849389] space-y-0.5 font-mono">
                        <div>Uptime: {day.uptimePoints.toFixed(1)} pts ({day.uptimeHours}h)</div>
                        <div>Bandwidth: {day.bandwidthPoints.toFixed(1)} pts ({day.dataMB.toFixed(1)} MB)</div>
                        <div>Referrals: +{day.referralPoints.toFixed(1)} pts</div>
                      </div>
                    </div>
                  )}

                  {/* Daily Bar */}
                  <div
                    className={`w-full max-w-[48px] rounded-t-lg transition-all relative overflow-hidden ${
                      isToday
                        ? "bg-[#26c764] shadow-[0_0_12px_rgba(38,199,100,0.3)]"
                        : "bg-white/10 hover:bg-white/20"
                    }`}
                    style={{ height: `${heightPercent}%` }}
                  >
                    {/* Multi-layered bar indicator when viewing "all" */}
                    {activeMetricFilter === "all" && (
                      <div className="absolute inset-0 flex flex-col justify-end pointer-events-none">
                        <div
                          className="bg-emerald-400/40 w-full"
                          style={{ height: `${(day.referralPoints / day.totalPoints) * 100}%` }}
                        />
                        <div
                          className="bg-blue-400/30 w-full"
                          style={{ height: `${(day.bandwidthPoints / day.totalPoints) * 100}%` }}
                        />
                      </div>
                    )}
                  </div>

                  {/* Day Label */}
                  <div className="mt-2 text-center">
                    <span className={`text-[11px] font-mono block ${isToday ? "text-[#26c764] font-bold" : "text-[#849389]"}`}>
                      {day.date}
                    </span>
                    {isToday && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[#26c764] mx-auto mt-1 animate-pulse" />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Graph Legend & Status */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 text-xs text-[#849389]">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#26c764]" />
                Uptime Points (1.25/m)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-blue-400/40" />
                Network Data (+1.50/MB)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400/40" />
                Referral Cut (20%/10%/5%)
              </span>
            </div>
            <span className="font-mono text-[11px]">Hover over any bar to inspect daily breakdown</span>
          </div>
        </div>
      </div>

      {/* Dual-Metric Mining Engine Card */}
      <div className="p-6 rounded-2xl bg-[#111613] border border-white/[0.08] space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-3 border-b border-white/[0.08]">
          <div>
            <div className="flex items-center gap-2">
              <Zap size={16} className="text-[#26c764]" />
              <h3 className="text-sm font-bold text-white">Dual-Metric Real-Time Mining Engine</h3>
              <span className="text-[10px] font-bold px-2 py-0.2 rounded bg-white/5 text-[#26c764] border border-white/10 font-mono">
                Epoch 1
              </span>
            </div>
            <p className="text-xs text-[#849389] mt-0.5">
              Continuous uptime duration combined with verified network throughput.
            </p>
          </div>
          <div className="flex items-center gap-2 bg-black/40 px-3 py-1.5 rounded-lg border border-white/10 text-xs font-mono">
            <span className="text-[#849389]">Mining Rate:</span>
            <span className="font-bold text-[#26c764]">
              {isConnected ? `+${data?.miningRates?.currentMiningRatePerMin ?? 1.19} pts/min` : "Paused"}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-xl bg-black/30 border border-white/5 space-y-1">
            <div className="flex justify-between items-center text-xs">
              <span className="font-medium text-white flex items-center gap-1.5">
                <Cpu size={13} className="text-[#26c764]" /> 1. Real-Time Uptime Base
              </span>
              <span className="font-mono text-[#26c764] font-bold">1.25 pts/min</span>
            </div>
            <p className="text-[11px] text-[#849389]">
              Earns 0.0208 pts/sec online. Current: <strong className="text-white font-mono">{(data?.node?.uptimePoints ?? 0).toFixed(1)} pts</strong>
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-black/30 border border-white/5 space-y-1">
            <div className="flex justify-between items-center text-xs">
              <span className="font-medium text-white flex items-center gap-1.5">
                <HardDrive size={13} className="text-blue-400" /> 2. Network Throughput
              </span>
              <span className="font-mono text-blue-400 font-bold">+1.50 pts/MB</span>
            </div>
            <p className="text-[11px] text-[#849389]">
              Minted for public web scraping. Current: <strong className="text-white font-mono">{(data?.node?.networkPoints ?? 0).toFixed(1)} pts</strong>
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-black/30 border border-white/5 space-y-1">
            <div className="flex justify-between items-center text-xs">
              <span className="font-medium text-white flex items-center gap-1.5">
                <ShieldCheck size={13} className="text-emerald-400" /> 3. Quality Multiplier
              </span>
              <span className="font-mono text-emerald-400 font-bold">{networkQuality}% Factor</span>
            </div>
            <p className="text-[11px] text-[#849389]">
              Residential broadband: <strong className="text-white font-mono">{(networkQuality / 100).toFixed(2)}x</strong> multiplier applied.
            </p>
          </div>
        </div>
      </div>

      {/* Connected Device Fleet Section */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-white">Connected Device Fleet</h3>
              <span className="text-xs px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[#849389] font-mono">
                {devices.length} Devices Registered
              </span>
            </div>
            <p className="text-xs text-[#849389]">
              Real-time hardware nodes routing bandwidth. Monitored for IP address, quality score, and online status.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {onlineCount} Online
            </span>
            <span className="text-xs flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 text-[#849389] border border-white/10 font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground" />
              {offlineCount} Offline
            </span>
          </div>
        </div>

        {/* Fleet Grid / Empty State */}
        {devices.length === 0 ? (
          <div className="p-8 rounded-2xl bg-[#111613] border border-white/[0.08] text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center mx-auto text-[#26c764]">
              <Laptop size={24} />
            </div>
            <h4 className="text-sm font-bold text-white">No Connected Devices Yet</h4>
            <p className="text-xs text-[#849389] max-w-md mx-auto leading-relaxed">
              Your account starts fresh with 0 dummy data. Launch the Aetheron Chrome Extension or click below to connect this browser workstation and begin harvesting real-time points.
            </p>
            <div className="pt-2">
              <button
                onClick={connectThisDevice}
                disabled={connecting}
                className="px-5 py-2.5 rounded-xl bg-[#26c764] hover:bg-[#2fe072] text-[#041007] font-bold text-xs inline-flex items-center gap-2 transition-colors active:scale-95 disabled:opacity-50"
              >
                <Power size={14} />
                {connecting ? "Connecting Node..." : "Connect This Workstation Node"}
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
                  className={`p-5 rounded-2xl border transition-colors flex flex-col justify-between ${
                    isOnline 
                      ? "bg-[#111613] border-white/20" 
                      : "bg-[#0c100d] border-white/5 opacity-85 hover:opacity-100"
                  }`}
                >
                  <div>
                    {/* Top Bar: Icon, Device Name, Online Badge */}
                    <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/[0.06]">
                      <div className="flex items-center gap-2.5">
                        <div className={`p-2 rounded-lg border ${
                          isOnline 
                            ? "bg-white/5 border-white/10 text-[#26c764]" 
                            : "bg-white/5 border-white/10 text-[#849389]"
                        }`}>
                          <DeviceIcon size={18} />
                        </div>
                        <div>
                          <h4 className="font-bold text-xs text-white line-clamp-1" title={device.deviceName}>
                            {device.deviceName}
                          </h4>
                          <span className="text-[10px] font-mono text-[#849389]">
                            {device.deviceId}
                          </span>
                        </div>
                      </div>
                      
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 border ${
                        isOnline 
                          ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/25" 
                          : "bg-white/5 text-[#849389] border-white/10"
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${isOnline ? "bg-emerald-400 animate-pulse" : "bg-[#849389]"}`} />
                        {device.status}
                      </span>
                    </div>

                    {/* Device Metrics List */}
                    <div className="py-3 space-y-2 text-xs">
                      <div className="flex justify-between items-center">
                        <span className="text-[#849389] flex items-center gap-1.5">
                          <Globe size={13} /> IP Address:
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-white font-medium">{device.ipAddress}</span>
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-white/5 text-[#26c764] border border-white/10">
                            {device.ipType}
                          </span>
                        </div>
                      </div>

                      <div className="flex justify-between items-center">
                        <span className="text-[#849389] flex items-center gap-1.5">
                          <Wifi size={13} /> Network Quality:
                        </span>
                        <span className={`font-bold font-mono ${device.networkQuality >= 80 ? "text-[#26c764]" : "text-amber-400"}`}>
                          {device.networkQuality}%
                        </span>
                      </div>

                      <div className="flex justify-between items-center">
                        <span className="text-[#849389] flex items-center gap-1.5">
                          <Cpu size={13} /> Active Uptime:
                        </span>
                        <span className="font-mono text-white">
                          {formatUptime(device.uptimeSeconds)}
                        </span>
                      </div>

                      <div className="flex justify-between items-center">
                        <span className="text-[#849389] flex items-center gap-1.5">
                          <HardDrive size={13} /> Data Shared:
                        </span>
                        <span className="font-mono text-white">
                          {device.dataProcessedMB.toFixed(1)} MB
                        </span>
                      </div>

                      <div className="flex justify-between items-center pt-2 border-t border-white/[0.06]">
                        <span className="text-[#849389]">Device Yield:</span>
                        <span className="text-xs font-bold font-mono text-[#26c764]">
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
                      className={`w-full py-2 px-3 rounded-xl font-bold text-xs flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98] ${
                        isOnline
                          ? "bg-rose-500/10 text-rose-300 border border-rose-500/20 hover:bg-rose-500/20"
                          : "bg-[#26c764] text-[#041007] hover:bg-[#2fe072]"
                      }`}
                    >
                      <Power size={13} />
                      {togglingId === device.deviceId 
                        ? "Synchronizing..." 
                        : isOnline 
                          ? "Pause Node" 
                          : "Connect Node"}
                    </button>
                    <p className="text-[10px] text-center text-[#849389] mt-1.5">
                      {isOnline ? "Broadcasting heartbeats" : `Last seen: ${device.lastSeen}`}
                    </p>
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
