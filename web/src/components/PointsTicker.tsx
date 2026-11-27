"use client";

import React from "react";

interface PointsTickerProps {
  points: number;
  rate?: string;
  label?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function PointsTicker({
  points,
  rate = "+1.25/m",
  label = "Epoch 1 Points",
  size = "md",
  className = "",
}: PointsTickerProps) {
  const sizeClasses = {
    sm: "text-2xl",
    md: "text-3xl sm:text-4xl",
    lg: "text-4xl sm:text-5xl",
  };

  return (
    <div className={`flex flex-col gap-1 ${className}`}>
      {label && (
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          {label}
        </span>
      )}
      <div className="flex items-baseline gap-2.5">
        <span className={`font-extrabold tracking-tight font-mono text-foreground ${sizeClasses[size]}`}>
          {points.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </span>
        {rate && (
          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/25 font-mono">
            {rate}
          </span>
        )}
      </div>
    </div>
  );
}
