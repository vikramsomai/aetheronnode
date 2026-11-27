"use client";

import React from "react";
import { Users } from "lucide-react";

export interface TierCardProps {
  tier?: 1 | 2 | 3;
  tierNumber?: 1 | 2 | 3;
  rate?: string;
  percentage?: string;
  title?: string;
  count?: number;
  memberCount?: number;
  earnings?: number | string;
  pointsEarned?: number | string;
  description: string;
  className?: string;
}

export function TierCard(props: TierCardProps) {
  const currentTier = props.tier ?? props.tierNumber ?? 1;
  const currentRate = props.rate ?? props.percentage ?? "20%";
  const currentCount = props.count ?? props.memberCount ?? 0;
  const currentEarnings = props.earnings ?? props.pointsEarned ?? 0;
  const currentTitle =
    props.title ??
    (currentTier === 1
      ? "Tier 1: Direct Network"
      : currentTier === 2
      ? "Tier 2: Secondary Network"
      : "Tier 3: Extended Network");

  return (
    <div
      className={`p-6 rounded-2xl bg-[#111613] border border-white/[0.08] flex flex-col justify-between hover:border-white/20 transition-colors ${
        props.className || ""
      }`}
    >
      <div>
        <div className="flex items-center justify-between mb-4">
          <span className="text-xs font-semibold text-[#849389]">
            {currentTitle}
          </span>
          <span className="text-[11px] font-bold text-[#26c764] bg-white/5 px-2.5 py-0.5 rounded border border-white/10 font-mono">
            {currentRate} Commission
          </span>
        </div>
        <div className="text-2xl font-bold mb-1 font-mono tracking-tight text-white">
          {typeof currentEarnings === "number"
            ? currentEarnings.toFixed(1)
            : currentEarnings}{" "}
          <span className="text-xs font-normal text-[#849389] font-sans">pts</span>
        </div>
        <p className="text-xs text-[#849389] leading-relaxed mt-2">{props.description}</p>
      </div>

      <div className="pt-4 mt-5 border-t border-white/[0.06] flex items-center justify-between text-xs text-[#849389]">
        <span>Active Referrals</span>
        <span className="font-semibold text-white flex items-center gap-1.5 font-mono">
          <Users size={13} className="text-[#26c764]" /> {currentCount} Operators
        </span>
      </div>
    </div>
  );
}
