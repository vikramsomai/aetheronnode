"use client";

import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { Download, CheckCircle2, Activity, Wifi, Gift, ShieldAlert, Cpu } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { authedFetch } from "@/lib/clientFetch";
import { getEpochInfo } from "@/lib/epoch";

interface HistoryRecord {
  id: string;
  type: string;
  category: "Uptime" | "Bandwidth" | "Referral" | "Milestone";
  amount: string;
  pointsNum: number;
  date: string;
  status: "Verified" | "Pending";
  details: string;
}

export default function HistoryPage() {
  const [records, setRecords] = useState<HistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [totalPoints, setTotalPoints] = useState(0);

  const epochInfo = getEpochInfo();
  const currentEpochLabel = epochInfo.epochLabel;

  useEffect(() => {
    async function loadLedger() {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        const user = session?.user;
        if (!user) {
          setLoading(false);
          return;
        }

        const [statusRes, refRes] = await Promise.all([
          authedFetch(`/api/node/status`).catch(() => null),
          authedFetch(`/api/referrals`).catch(() => null),
        ]);

        const statusData = statusRes && statusRes.ok ? await statusRes.json() : null;
        const refData = refRes && refRes.ok ? await refRes.json() : null;

        const ledger: HistoryRecord[] = [];
        const node = statusData?.node;
        const refInfo = refData?.data;

        if (statusData?.totalPoints) {
          setTotalPoints(statusData.totalPoints);
        }

        // 1. Real Uptime Points Entry
        if (node && node.uptimePoints > 0) {
          ledger.push({
            id: "tx-uptime-01",
            type: `${currentEpochLabel} Residential Uptime`,
            category: "Uptime",
            amount: `+${node.uptimePoints.toFixed(1)} pts`,
            pointsNum: node.uptimePoints,
            date: "Today, Session Active",
            status: "Verified",
            details: `${Math.round(node.uptimeSeconds / 60)} minutes active (${node.networkQuality}% residential quality)`,
          });
        }

        // 2. Real Network Bandwidth Entry
        if (node && node.networkPoints > 0) {
          ledger.push({
            id: "tx-bandwidth-01",
            type: "Encrypted Web Data Routing",
            category: "Bandwidth",
            amount: `+${node.networkPoints.toFixed(1)} pts`,
            pointsNum: node.networkPoints,
            date: "Today, Session Active",
            status: "Verified",
            details: `${node.dataProcessedMB.toFixed(1)} MB shared at 1.50 pts/MB`,
          });
        }

        // 3. Real Referral Tier 1 Commission
        if (refInfo && refInfo.tier1Earnings > 0) {
          ledger.push({
            id: "tx-ref-t1",
            type: "Tier 1 Direct Referral Yield (20%)",
            category: "Referral",
            amount: `+${refInfo.tier1Earnings.toFixed(1)} pts`,
            pointsNum: refInfo.tier1Earnings,
            date: `${currentEpochLabel} Accrual`,
            status: "Verified",
            details: `Commission earned from ${refInfo.tier1Count} direct invites`,
          });
        }

        // 4. Real Referral Tier 2 Commission
        if (refInfo && refInfo.tier2Earnings > 0) {
          ledger.push({
            id: "tx-ref-t2",
            type: "Tier 2 Sub-Network Yield (10%)",
            category: "Referral",
            amount: `+${refInfo.tier2Earnings.toFixed(1)} pts`,
            pointsNum: refInfo.tier2Earnings,
            date: `${currentEpochLabel} Accrual`,
            status: "Verified",
            details: `Commission earned from ${refInfo.tier2Count} Tier 2 invites`,
          });
        }

        // 5. Real Referral Tier 3 Commission
        if (refInfo && refInfo.tier3Earnings > 0) {
          ledger.push({
            id: "tx-ref-t3",
            type: "Tier 3 Extended Network Yield (5%)",
            category: "Referral",
            amount: `+${refInfo.tier3Earnings.toFixed(1)} pts`,
            pointsNum: refInfo.tier3Earnings,
            date: `${currentEpochLabel} Accrual`,
            status: "Verified",
            details: `Commission earned from ${refInfo.tier3Count} Tier 3 invites`,
          });
        }

        // 6. Real Milestone Bonuses
        if (refInfo && refInfo.milestonePoints > 0) {
          ledger.push({
            id: "tx-milestone-01",
            type: "100-Hour Uptime Milestone Bonus",
            category: "Milestone",
            amount: `+${refInfo.milestonePoints.toLocaleString()} pts`,
            pointsNum: refInfo.milestonePoints,
            date: `${currentEpochLabel} Milestone`,
            status: "Verified",
            details: `${refInfo.milestonesReached} referee accounts hit 100 qualifying uptime hours`,
          });
        }

        setRecords(ledger);
      } catch (err) {
        console.error("Failed to load history ledger:", err);
      } finally {
        setLoading(false);
      }
    }

    loadLedger();
  }, [currentEpochLabel]);

  const exportCSV = () => {
    if (records.length === 0) return;
    const headers = "Activity,Category,Amount,Details,Status,Date\n";
    const rows = records
      .map(
        (r) =>
          `"${r.type}","${r.category}","${r.amount}","${r.details}","${r.status}","${r.date}"`
      )
      .join("\n");
    const blob = new Blob([headers + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `aetheron-${epochInfo.isGenesis ? "genesis" : `s${epochInfo.seasonNumber}-e${epochInfo.epochNumber}`}-ledger-${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case "Uptime":
        return <Wifi size={16} className="text-[#26c764]" />;
      case "Bandwidth":
        return <Activity size={16} className="text-blue-400" />;
      case "Referral":
        return <Gift size={16} className="text-emerald-400" />;
      case "Milestone":
        return <CheckCircle2 size={16} className="text-[#26c764]" />;
      default:
        return <Cpu size={16} className="text-[#849389]" />;
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Quiet Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-white">{currentEpochLabel} Ledger</h1>
            <span className="text-xs px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[#849389] font-mono">
              Live Verified
            </span>
          </div>
          <p className="text-sm text-[#849389] mt-1">
            Verifiable transaction breakdown derived from active node telemetry and referral smart contracts.
          </p>
        </div>

        <button
          onClick={exportCSV}
          disabled={records.length === 0}
          className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 transition-colors flex items-center justify-center gap-2 text-xs font-semibold text-white disabled:opacity-40"
        >
          <Download size={14} /> Export CSV Ledger
        </button>
      </div>

      {/* Ledger Table Container */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#111613] overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-sm text-[#849389] font-mono">
            Synchronizing live ledger records from node cluster...
          </div>
        ) : records.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center mx-auto text-[#849389]">
              <Cpu size={20} />
            </div>
            <h3 className="font-semibold text-sm text-white">No Ledger Entries Yet</h3>
            <p className="text-xs text-[#849389] max-w-sm mx-auto">
              Start your Aetheron Chrome extension or desktop node to begin generating live verifiable {currentEpochLabel} records.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-white/[0.08] bg-black/20 text-[11px] text-[#849389] uppercase tracking-wider font-semibold">
                  <th className="px-6 py-3.5">Activity</th>
                  <th className="px-6 py-3.5">Category</th>
                  <th className="px-6 py-3.5">Status</th>
                  <th className="px-6 py-3.5 text-right">Yield</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-xs">
                {records.map((tx, i) => (
                  <tr key={tx.id || i} className="hover:bg-white/[0.02] transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="p-2 rounded-lg bg-black/40 border border-white/5 flex-shrink-0">
                          {getCategoryIcon(tx.category)}
                        </div>
                        <div>
                          <div className="font-medium text-white">{tx.type}</div>
                          <div className="text-[11px] text-[#849389] mt-0.5">{tx.details}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="text-[11px] px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[#849389]">
                        {tx.category}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-1.5 font-medium text-[#26c764]">
                        <CheckCircle2 size={13} />
                        {tx.status}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-right">
                      <span className="font-bold text-[#26c764] font-mono text-sm">
                        {tx.amount}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="p-4 px-6 border-t border-white/[0.08] bg-black/20 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#849389]">
          <span>{currentEpochLabel} Ledger automatically snapshot at epoch conclusion.</span>
          <span className="font-mono text-white">
            Total Verified Accrual: <strong className="text-[#26c764]">{totalPoints.toLocaleString()} pts</strong>
          </span>
        </div>
      </div>
    </div>
  );
}
