"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  Users,
  Copy,
  CheckCircle2,
  Gift,
  ArrowUpRight,
  ShieldCheck,
  Sparkles,
  Play,
  GitFork,
  ArrowRight,
  Zap,
  Info,
  Check,
  ChevronDown,
  Share2,
  Send,
} from "lucide-react";
import { TierCard } from "@/components/TierCard";
import { supabase } from "@/lib/supabase";
import { authedFetch } from "@/lib/clientFetch";
import type { User as SupabaseUser } from "@supabase/supabase-js";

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

export default function RewardsPage() {
  const [referralData, setReferralData] = useState<ReferralTierData | null>(null);
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [copied, setCopied] = useState(false);
  const [loading, setLoading] = useState(true);
  const [filterTier, setFilterTier] = useState<"all" | 1 | 2 | 3>("all");

  // New Referee Registration Modal

  const userRef = useRef<SupabaseUser | null>(null);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const fetchReferrals = useCallback(async (activeUser?: SupabaseUser | null) => {
    const u = activeUser || userRef.current;
    if (!u) {
      setLoading(false);
      return;
    }

    try {
      const res = await authedFetch(`/api/referrals`);
      if (res.ok) {
        const json = await res.json();
        if (json.data) {
          setReferralData(json.data);
        }
      }
    } catch (err: any) {
      console.warn("Referral fetch paused:", err?.message || err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!isMounted) return;
      const u = session?.user || null;
      setUser(u);
      if (u) fetchReferrals(u);
      else setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!isMounted) return;
      const u = session?.user || null;
      if (u?.id !== userRef.current?.id) {
        setUser(u);
        if (u) fetchReferrals(u);
        else setLoading(false);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [fetchReferrals]);

  const referralCode = referralData?.referralCode || "AETH-VIP99";
  const referralLink =
    typeof window !== "undefined"
      ? `${window.location.origin}/signup?ref=${referralCode}`
      : `http://localhost:3000/signup?ref=${referralCode}`;

  const copyLink = () => {
    navigator.clipboard.writeText(referralLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const shareText =
    "I'm earning Aether Points for my residential uptime with the Aetheron Node. Join me:";
  const shareX = () => {
    const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(
      shareText
    )}&url=${encodeURIComponent(referralLink)}`;
    window.open(url, "_blank", "noopener,noreferrer,width=600,height=480");
  };
  const shareTelegram = () => {
    const url = `https://t.me/share/url?url=${encodeURIComponent(
      referralLink
    )}&text=${encodeURIComponent(shareText)}`;
    window.open(url, "_blank", "noopener,noreferrer,width=600,height=480");
  };

  const tier1Count = referralData?.tier1Count ?? 0;
  const tier2Count = referralData?.tier2Count ?? 0;
  const tier3Count = referralData?.tier3Count ?? 0;
  const tier1Earnings = referralData?.tier1Earnings ?? 0;
  const tier2Earnings = referralData?.tier2Earnings ?? 0;
  const tier3Earnings = referralData?.tier3Earnings ?? 0;
  const milestonePoints = referralData?.milestonePoints ?? 0;
  const milestonesReached = referralData?.milestonesReached ?? 0;
  const referralsList = referralData?.referrals ?? [];

  const totalReferralEarnings = Math.round(
    tier1Earnings + tier2Earnings + tier3Earnings + milestonePoints
  );

  // Filtered referrals list
  // Filtered referrals list
  const filteredReferrals = referralsList.filter((ref) => {
    if (filterTier === "all") return true;
    return ref.tier === filterTier;
  });

  const tiers = [
    {
      tier: "Tier 1: Direct Invites",
      rate: "20%",
      count: tier1Count,
      earnings: (tier1Earnings ?? 0).toFixed(1),
      desc: "Earn 20% of all node points earned by operators who register via your personal link.",
    },
    {
      tier: "Tier 2: Sub-Network",
      rate: "10%",
      count: tier2Count,
      earnings: (tier2Earnings ?? 0).toFixed(1),
      desc: "Earn 10% from operators invited by your Tier 1 direct ambassadors.",
    },
    {
      tier: "Tier 3: Extended Network",
      rate: "5%",
      count: tier3Count,
      earnings: (tier3Earnings ?? 0).toFixed(1),
      desc: "Earn 5% from operators invited by your secondary Tier 2 network.",
    },
  ];

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="pb-4 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Rewards & Referrals</h1>
          <p className="text-sm text-[#849389] mt-1">
            Aetheron 3-Tier Commission Cascade (20% / 10% / 5%) and 100-Hour Uptime Milestones.
          </p>
        </div>
      </div>

      {/* Referral Link Card */}
      <div className="p-6 sm:p-7 rounded-2xl bg-[#111613] border border-white/[0.08] space-y-4">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs px-2.5 py-0.5 rounded bg-white/5 border border-white/10 text-[#26c764] font-semibold">
                Epoch 1 Genesis Referral Contract
              </span>
              <span className="text-[11px] text-[#849389] font-mono">
                Lineage: 3 Tiers Deep
              </span>
            </div>
            <h2 className="text-lg font-bold text-white">Invite Operators & Earn Commission</h2>
            <p className="text-xs text-[#849389] max-w-xl leading-relaxed">
              Every invited referee who reaches 100 active uptime hours unlocks a <strong className="text-white">+5,000 pt boost</strong> for themselves, and a matching <strong className="text-white">+2,500 pt bonus</strong> for you, plus continuous 20% / 10% / 5% uptime & bandwidth harvest.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full md:w-auto">
            <div className="px-4 py-2.5 bg-black/40 rounded-xl border border-white/10 font-mono text-xs text-[#26c764] font-semibold select-all text-center">
              {referralCode}
            </div>
            <button
              onClick={copyLink}
              className="px-5 py-2.5 rounded-xl bg-[#26c764] text-[#041007] font-bold text-xs hover:bg-[#2fe072] transition-colors flex items-center justify-center gap-2 active:scale-[0.98]"
            >
              {copied ? <CheckCircle2 size={15} /> : <Copy size={15} />}
              {copied ? "Copied Link" : "Copy Link"}
            </button>
          </div>
        </div>
      </div>

      {/* Social Share Card */}
      <div className="p-5 sm:p-6 rounded-2xl bg-[#111613] border border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-[#26c764]/10 border border-[#26c764]/20 text-[#26c764]">
            <Share2 size={18} />
          </div>
          <div>
            <h3 className="text-sm font-bold text-white">Share your referral link</h3>
            <p className="text-xs text-[#849389] mt-0.5">
              Invite operators to earn the two-sided +1,000 pt welcome boost after 24h uptime.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <button
            onClick={shareX}
            className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-black/40 border border-white/10 hover:border-[#26c764]/40 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <Share2 size={14} className="text-[#26c764]" />
            Share on X
          </button>
          <button
            onClick={shareTelegram}
            className="flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-black/40 border border-white/10 hover:border-[#26c764]/40 text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
          >
            <Send size={14} className="text-[#26c764]" />
            Telegram
          </button>
        </div>
      </div>

      {/* 3-Tier Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {tiers.map((t, idx) => (
          <TierCard
            key={idx}
            tierNumber={(idx + 1) as 1 | 2 | 3}
            percentage={t.rate}
            title={t.tier}
            description={t.desc}
            memberCount={t.count}
            pointsEarned={t.earnings}
          />
        ))}
      </div>

      {/* 3-Tier Recursive Lineage Architecture Guide & System Design */}
      <div className="p-6 rounded-2xl bg-[#111613] border border-white/[0.08] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-white/[0.06]">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <GitFork size={16} className="text-[#26c764]" />
              3-Tier Recursive Commission Engine & Architecture
            </h3>
            <p className="text-xs text-[#849389] mt-0.5">
              Protocol smart-contract commission cascade computed dynamically per heartbeat
            </p>
          </div>
          <span className="text-xs font-mono text-[#26c764] bg-[#26c764]/10 px-2.5 py-1 rounded border border-[#26c764]/20 font-semibold self-start sm:self-auto">
            Verifiable Non-Dilutive Minting
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-4 rounded-xl bg-black/30 border border-white/5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white">Tier 1: Direct Lineage</span>
              <span className="text-xs font-mono text-[#26c764] font-bold">20% Cut</span>
            </div>
            <p className="text-[11px] text-[#849389] leading-relaxed">
              Invited directly by you. When their node earns 100 points, the network credits 20 bonus points to your balance without deducting from theirs.
            </p>
            <div className="text-[10px] font-mono text-white/50 bg-black/40 px-2 py-1 rounded">
              P_comm = 0.20 × Points_uptime
            </div>
          </div>

          <div className="p-4 rounded-xl bg-black/30 border border-white/5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white">Tier 2: Sub-Network</span>
              <span className="text-xs font-mono text-[#26c764] font-bold">10% Cut</span>
            </div>
            <p className="text-[11px] text-[#849389] leading-relaxed">
              Invited by your Tier 1 members. When they earn 100 points, their direct referrer earns 20 points, and you earn an additional 10 points.
            </p>
            <div className="text-[10px] font-mono text-white/50 bg-black/40 px-2 py-1 rounded">
              P_comm = 0.10 × Points_uptime
            </div>
          </div>

          <div className="p-4 rounded-xl bg-black/30 border border-white/5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white">Tier 3: Extended Network</span>
              <span className="text-xs font-mono text-[#26c764] font-bold">5% Cut</span>
            </div>
            <p className="text-[11px] text-[#849389] leading-relaxed">
              Invited by Tier 2 members. Deep downstream network expansion passing a 5% commission cut to your genesis wallet.
            </p>
            <div className="text-[10px] font-mono text-white/50 bg-black/40 px-2 py-1 rounded">
              P_comm = 0.05 × Points_uptime
            </div>
          </div>
        </div>
      </div>

      {/* Milestone Bonuses Card */}
      <div className="p-6 rounded-2xl bg-[#111613] border border-white/[0.08] space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Sparkles size={16} className="text-[#26c764]" />
              100-Hour Uptime Milestones
            </h3>
            <p className="text-xs text-[#849389]">
              Verifiable milestone payouts unlocked when a referee achieves 100 cumulative uptime hours
            </p>
          </div>
          <span className="text-xs font-mono font-bold text-[#26c764]">
            +{(milestonePoints ?? 0).toLocaleString()} pts ({milestonesReached ?? 0} unlocked)
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl bg-black/30 border border-white/5 flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-white">Referrer Milestone Bonus</div>
              <div className="text-[11px] text-[#849389]">Unlocked per direct referee reaching 100h</div>
            </div>
            <span className="text-xs font-bold text-[#26c764] font-mono">+2,500 pts</span>
          </div>

          <div className="p-4 rounded-xl bg-black/30 border border-white/5 flex items-center justify-between">
            <div>
              <div className="text-xs font-medium text-white">Referee Starter Boost</div>
              <div className="text-[11px] text-[#849389]">Direct bonus unlocked for new operator at 100h</div>
            </div>
            <span className="text-xs font-bold text-[#26c764] font-mono">+5,000 pts</span>
          </div>
        </div>
      </div>

      {/* Referral Activity Table with Tier Tabs */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#111613] overflow-hidden space-y-0">
        <div className="p-4 px-6 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-sm text-white">Referral Network Activity & Lineage Tree</h3>
            <p className="text-xs text-[#849389]">Real-time tracking of active referee nodes and commission cuts</p>
          </div>
          <div className="flex items-center gap-1.5 bg-black/40 p-1 rounded-xl border border-white/5">
            <button
              onClick={() => setFilterTier("all")}
              className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                filterTier === "all"
                  ? "bg-[#26c764] text-[#041007] font-bold"
                  : "text-[#849389] hover:text-white"
              }`}
            >
              All ({referralsList.length})
            </button>
            <button
              onClick={() => setFilterTier(1)}
              className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                filterTier === 1
                  ? "bg-[#26c764] text-[#041007] font-bold"
                  : "text-[#849389] hover:text-white"
              }`}
            >
              Tier 1 (20%)
            </button>
            <button
              onClick={() => setFilterTier(2)}
              className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                filterTier === 2
                  ? "bg-[#26c764] text-[#041007] font-bold"
                  : "text-[#849389] hover:text-white"
              }`}
            >
              Tier 2 (10%)
            </button>
            <button
              onClick={() => setFilterTier(3)}
              className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                filterTier === 3
                  ? "bg-[#26c764] text-[#041007] font-bold"
                  : "text-[#849389] hover:text-white"
              }`}
            >
              Tier 3 (5%)
            </button>
          </div>
        </div>

        {filteredReferrals.length === 0 ? (
          <div className="p-10 text-center text-xs text-[#849389]">
            No referrals found in this tier tier yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-white/[0.08] bg-black/20 text-[11px] text-[#849389] uppercase tracking-wider font-semibold">
                  <th className="px-6 py-3.5">Referee & Lineage</th>
                  <th className="px-6 py-3.5">Tier & Cut</th>
                  <th className="px-6 py-3.5">Node Yield</th>
                  <th className="px-6 py-3.5">100h Milestone</th>
                  <th className="px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5 text-right">Commission to You</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-xs">
                {filteredReferrals.map((ref) => {
                  const uptime = ref.uptimeHours ?? 0;
                  const percent = Math.min(100, Math.round((uptime / 100) * 100));
                  const ptsGen = ref.pointsGenerated ?? 0;
                  const dataMB = ref.dataProcessedMB ?? 0;
                  const ptsContr = ref.pointsContributed ?? 0;
                  return (
                    <tr key={ref.id} className="hover:bg-white/[0.02] transition-colors">
                      <td className="px-6 py-3.5">
                        <div className="font-medium text-white">{ref.email}</div>
                        <div className="text-[11px] text-[#849389] flex items-center gap-1 mt-0.5">
                          <span>Invited by:</span>
                          <span className="text-white/70 font-mono">
                            {ref.parentEmail || "You (Operator)"}
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-3.5">
                        <span className="text-[11px] px-2 py-0.5 rounded bg-white/5 border border-white/10 text-white font-mono">
                          Tier {ref.tier} ({ref.tier === 1 ? "20%" : ref.tier === 2 ? "10%" : "5%"})
                        </span>
                      </td>
                      <td className="px-6 py-3.5 font-mono text-[#849389]">
                        <div>{ptsGen.toLocaleString()} pts</div>
                        <div className="text-[10px] text-white/40">{dataMB.toFixed(1)} MB</div>
                      </td>
                      <td className="px-6 py-3.5">
                        <div className="flex items-center gap-2">
                          <div className="w-16 bg-white/10 h-1.5 rounded-full overflow-hidden">
                            <div
                              className={`h-full transition-all ${
                                ref.milestoneReached ? "bg-[#26c764]" : "bg-emerald-500/70"
                              }`}
                              style={{ width: `${percent}%` }}
                            />
                          </div>
                          <span className="text-[11px] font-mono text-[#849389]">
                            {uptime}/100h
                          </span>
                          {ref.milestoneReached && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#26c764]/10 text-[#26c764] border border-[#26c764]/20 font-semibold">
                              +2,500
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-3.5">
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                            ref.status === "Active"
                              ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                              : "bg-white/5 text-muted-foreground"
                          }`}
                        >
                          {ref.status || "Active"}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 text-right font-bold text-[#26c764] font-mono">
                        +{ptsContr.toFixed(1)} pts
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

    </div>
  );
}
