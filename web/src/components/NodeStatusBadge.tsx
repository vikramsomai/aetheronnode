"use client";

import React from "react";

interface NodeStatusBadgeProps {
  status: "connected" | "disconnected" | "vpn";
  ipAddress?: string;
  className?: string;
}

export function NodeStatusBadge({ status, ipAddress, className = "" }: NodeStatusBadgeProps) {
  const configs = {
    connected: {
      label: "Node Connected",
      containerClass: "bg-emerald-500/10 text-emerald-400 border-emerald-500/25",
      dotClass: "bg-emerald-400",
      ping: true,
    },
    disconnected: {
      label: "Node Disconnected",
      containerClass: "bg-rose-500/10 text-rose-400 border-rose-500/25",
      dotClass: "bg-rose-400",
      ping: false,
    },
    vpn: {
      label: "VPN/Proxy Detected (0% Points)",
      containerClass: "bg-amber-500/10 text-amber-400 border-amber-500/30",
      dotClass: "bg-amber-400",
      ping: false,
    },
  };

  const current = configs[status] || configs.disconnected;

  return (
    <div
      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full border text-xs font-semibold backdrop-blur-md transition-all ${current.containerClass} ${className}`}
    >
      <span className="relative flex h-2 w-2">
        {current.ping && (
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
        )}
        <span className={`relative inline-flex rounded-full h-2 w-2 ${current.dotClass}`} />
      </span>
      <span>{current.label}</span>
      {ipAddress && (
        <span className="text-[11px] opacity-75 font-mono ml-1 border-l border-white/10 pl-2">
          {ipAddress}
        </span>
      )}
    </div>
  );
}
