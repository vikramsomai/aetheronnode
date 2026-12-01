"use client";

import { useState } from "react";

export interface DailyPointsDay {
  date: string; // "Dec 1"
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

export type PointsMetric = "all" | "uptime" | "bandwidth" | "referral";

// One colour per kind of point. Uptime is the brand accent; the rest are muted
// so the stack reads bottom-up without competing with it.
export const SERIES = [
  { key: "uptime", label: "Uptime", color: "#26c764" },
  { key: "bandwidth", label: "Data measured", color: "#5b8def" },
  { key: "referral", label: "Referrals", color: "#d9a441" },
  { key: "bonus", label: "Bonuses", color: "#7d8a83" },
] as const;

type SeriesKey = (typeof SERIES)[number]["key"];

// Bonuses (daily claim, welcome boosts) are in the day's total but have no
// column of their own, so they are whatever the other three do not explain.
function parts(d: DailyPointsDay): Record<SeriesKey, number> {
  const uptime = Math.max(0, d.uptimePoints || 0);
  const bandwidth = Math.max(0, d.bandwidthPoints || 0);
  const referral = Math.max(0, d.referralPoints || 0);
  const bonus = Math.max(0, (d.totalPoints || 0) - uptime - bandwidth - referral);
  return { uptime, bandwidth, referral, bonus };
}

function valueFor(d: DailyPointsDay, metric: PointsMetric): number {
  if (metric === "all") return Math.max(0, d.totalPoints || 0);
  return parts(d)[metric];
}

// Round the axis maximum up to 1, 2, 2.5 or 5 × 10^n so gridlines land on
// readable numbers.
function niceCeil(v: number): number {
  if (v <= 0) return 10;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 2, 2.5, 5, 10]) {
    if (v <= m * exp) return m * exp;
  }
  return 10 * exp;
}

const fmt = (n: number, digits = 1) =>
  n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

const axisFmt = (n: number) =>
  n >= 1000 ? `${(n / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}k` : `${Math.round(n)}`;

export default function DailyPointsChart({
  days,
  metric,
  labelEvery = 1,
}: {
  days: DailyPointsDay[];
  metric: PointsMetric;
  /** Show every Nth day label (today and the 1st of a month are always shown). */
  labelEvery?: number;
}) {
  const [active, setActive] = useState<number | null>(null);

  const values = days.map((d) => valueFor(d, metric));
  const max = niceCeil(Math.max(0, ...values));
  const hasData = values.some((v) => v > 0);
  const ticks = [max, max / 2, 0];
  const visibleSeries = metric === "all" ? SERIES : SERIES.filter((s) => s.key === metric);

  return (
    <div>
      <div className="flex gap-3">
        {/* Y axis */}
        <div className="relative h-48 w-10 shrink-0 text-right font-mono text-[11px] text-[#83948a] tabular-nums">
          {ticks.map((t, i) => (
            <span
              key={i}
              className="absolute right-0 -translate-y-1/2"
              style={{ top: `${(i / (ticks.length - 1)) * 100}%` }}
            >
              {axisFmt(t)}
            </span>
          ))}
        </div>

        <div className="relative min-w-0 flex-1">
          {/* Gridlines */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-48">
            {ticks.map((_, i) => (
              <div
                key={i}
                className={`absolute inset-x-0 h-px ${i === ticks.length - 1 ? "bg-white/[0.12]" : "bg-white/[0.05]"}`}
                style={{ top: `${(i / (ticks.length - 1)) * 100}%` }}
              />
            ))}
          </div>

          {!hasData && (
            <div className="pointer-events-none absolute inset-x-0 top-0 flex h-48 items-center justify-center text-xs text-[#83948a]">
              No points recorded in this period yet
            </div>
          )}

          {/* Bars */}
          <div className="relative flex h-48 items-end gap-[3px] sm:gap-1.5">
            {days.map((d, i) => {
              const v = values[i];
              const p = parts(d);
              const heightPct = (v / max) * 100;
              const isActive = active === i;
              const alignClass =
                i < days.length / 3 ? "left-0" : i > (days.length * 2) / 3 ? "right-0" : "left-1/2 -translate-x-1/2";

              return (
                <div
                  key={`${d.date}-${i}`}
                  tabIndex={0}
                  role="img"
                  aria-label={`${d.date}: ${fmt(d.totalPoints)} points`}
                  className="group relative flex h-full flex-1 cursor-default flex-col items-center justify-end outline-none"
                  onMouseEnter={() => setActive(i)}
                  onMouseLeave={() => setActive(null)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                >
                  {v > 0 ? (
                    <div
                      className={`flex w-full max-w-[28px] flex-col-reverse overflow-hidden rounded-t-[3px] transition-opacity duration-150 ${
                        active !== null && !isActive ? "opacity-50" : "opacity-100"
                      } ${d.isLive ? "ring-1 ring-[#26c764]/60 ring-offset-1 ring-offset-[#121814]" : ""}`}
                      style={{ height: `${Math.max(heightPct, 1.5)}%` }}
                    >
                      {visibleSeries.map((s) =>
                        p[s.key] > 0 ? (
                          <div key={s.key} style={{ height: `${(p[s.key] / v) * 100}%`, background: s.color }} />
                        ) : null
                      )}
                    </div>
                  ) : (
                    // Zero or future day: a hairline stub, never a fake bar.
                    <div
                      className={`h-[2px] w-full max-w-[28px] rounded-full ${
                        d.isUpcoming ? "bg-white/[0.04]" : "bg-white/[0.12]"
                      }`}
                    />
                  )}

                  {isActive && (
                    <div
                      className={`pointer-events-none absolute bottom-full z-30 mb-2 min-w-[184px] rounded-lg border border-white/[0.12] bg-[#0e1310] p-3 text-xs shadow-lg ${alignClass}`}
                    >
                      <div className="flex items-baseline justify-between gap-4">
                        <span className="font-medium text-[#f2f7f4]">
                          {d.date}
                          {d.isLive ? <span className="ml-1.5 text-[#26c764]">today</span> : null}
                        </span>
                        <span className="font-mono tabular-nums text-[#f2f7f4]">{fmt(d.totalPoints)}</span>
                      </div>
                      {d.isUpcoming ? (
                        <div className="mt-1 text-[#83948a]">Not started</div>
                      ) : (
                        <div className="mt-2 space-y-1 font-mono text-[11px] tabular-nums text-[#a9b5ae]">
                          {SERIES.map((s) => (
                            <div key={s.key} className="flex items-center justify-between gap-4">
                              <span className="flex items-center gap-1.5 font-sans">
                                <span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />
                                {s.label}
                              </span>
                              <span>{fmt(p[s.key])}</span>
                            </div>
                          ))}
                          <div className="flex justify-between gap-4 border-t border-white/[0.06] pt-1 text-[#83948a]">
                            <span className="font-sans">Uptime · data</span>
                            <span>
                              {fmt(d.uptimeHours)}h · {fmt(d.dataMB)} MB
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* X labels */}
          <div className="mt-2 flex gap-[3px] sm:gap-1.5">
            {days.map((d, i) => {
              const showMonth = i === 0 || d.dayNumber === 1;
              const show = d.isLive || showMonth || i % labelEvery === 0;
              return (
                <div
                  key={`${d.date}-label-${i}`}
                  className={`flex min-w-0 flex-1 justify-center overflow-visible whitespace-nowrap font-mono text-[11px] tabular-nums ${
                    d.isLive ? "font-medium text-[#26c764]" : d.isUpcoming ? "text-[#54645b]" : "text-[#83948a]"
                  }`}
                >
                  {show ? (showMonth ? d.date : d.dayNumber) : " "}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 pl-[52px] text-xs text-[#83948a]">
        {visibleSeries.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}
