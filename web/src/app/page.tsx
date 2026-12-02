"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { motion, useInView, animate } from "framer-motion";
import { dashboardHref, authHref } from "@/lib/appUrl";
import { supabase } from "@/lib/supabase";
import {
  ArrowRight,
  Wifi,
  CheckCircle2,
  Lock,
  XCircle,
  Download,
  Radio,
  Coins,
  ShieldCheck,
  Gauge,
  Smartphone,
  Monitor,
  Puzzle,
  ChevronDown,
  type LucideIcon,
} from "lucide-react";

const CHROME_STORE_URL =
  "https://chromewebstore.google.com/detail/aetheron-node-%E2%80%94-web-relia/nlgfndfkdlfbbnjgnkhknlondbjkocgm";

/* Animated number that counts up the first time it scrolls into view. */
function CountUp({
  to,
  decimals = 0,
  suffix = "",
}: {
  to: number;
  decimals?: number;
  suffix?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-80px" });
  const [val, setVal] = useState(0);

  useEffect(() => {
    if (!inView) return;
    const controls = animate(0, to, {
      duration: 1.6,
      ease: [0.23, 1, 0.32, 1],
      onUpdate: (v) => setVal(v),
    });
    return () => controls.stop();
  }, [inView, to]);

  return (
    <span ref={ref} className="tabular-figures">
      {val.toFixed(decimals)}
      {suffix}
    </span>
  );
}

const RANKS: { name: string; pts: string; perk: string }[] = [
  { name: "Iron", pts: "0", perk: "Standard 1.0× accumulation" },
  { name: "Bronze", pts: "5,000", perk: "Priority pool access" },
  { name: "Silver", pts: "25,000", perk: "Tier 1 multiplier boost" },
  { name: "Gold", pts: "100,000", perk: "Early airdrop snapshot" },
  { name: "Platinum", pts: "250,000", perk: "VIP priority pool" },
  { name: "Diamond", pts: "500,000", perk: "Epoch governance voting" },
  { name: "Titan", pts: "5,000,000", perk: "Foundation advisory seat" },
];

const STEPS: { icon: LucideIcon; title: string; body: string }[] = [
  {
    icon: Puzzle,
    title: "Install the node",
    body: "Add the Aetheron extension to Chrome. Your residential IP is classified and quality-scored in seconds.",
  },
  {
    icon: Radio,
    title: "Uptime gets measured",
    body: "The node periodically pings a small, fixed allowlist of public endpoints to measure latency and stability. No traffic is proxied or routed.",
  },
  {
    icon: Coins,
    title: "Points accrue every minute",
    body: "Verified uptime earns protocol points around the clock. Referrals cascade 20 / 10 / 5% across three tiers.",
  },
];

const FAQS: { q: string; a: string }[] = [
  {
    q: "Does Aetheron ever see my browsing data?",
    a: "No. The node only measures uptime and pings a fixed allowlist of public endpoints for latency and stability. It never proxies or routes your traffic, and your history, tabs, cookies, passwords and local files are never inspected.",
  },
  {
    q: "Which connections actually earn points?",
    a: "Residential IPs with a network quality score of 75% or higher. Datacenter, VPN and proxy routes are detected and have point accumulation suppressed to protect the network from anti-bot bans.",
  },
  {
    q: "How do the three referral tiers work?",
    a: "You earn 20% of direct invites' node points, 10% of their sub-network, and 5% of the extended third tier. Commissions are non-dilutive — they never reduce what your referees earn.",
  },
  {
    q: "When do points convert to tokens?",
    a: "Each epoch is one calendar month and each season has 12 epochs. Season 1 began on 1 December 2026, and Season 2 starts on 1 December 2027. Points accrued during Genesis (November 2026) and Season 1 feed the first snapshot. Aether Points are testnet/loyalty points with no guaranteed cash or token value.",
  },
];

export default function LandingPage() {
  // The right-column card is a self-contained interactive SIMULATION of a running
  // node (not the visitor's real telemetry). It starts in an active state so the
  // product is immediately legible, and the point counter increments live.
  const [nodeConnected, setNodeConnected] = useState(true);
  const [livePoints, setLivePoints] = useState(1284.5);
  const [uptimeSec, setUptimeSec] = useState(3725);
  const [refCount, setRefCount] = useState(10);
  const [realIp] = useState("103.xx.xx.42");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [netStats, setNetStats] = useState<{ operators: number; onlineNodes: number } | null>(null);
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  useEffect(() => {
    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        setIsLoggedIn(Boolean(session?.user));
      })
      .catch(() => {});

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setIsLoggedIn(Boolean(session?.user));
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    fetch("/api/network/stats")
      .then((res) => res.json())
      .then((data) => {
        if (data?.stats) {
          setNetStats({ operators: data.stats.operators || 0, onlineNodes: data.stats.onlineNodes || 0 });
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!nodeConnected) return;
    const interval = setInterval(() => {
      setLivePoints((prev) => Math.round((prev + 0.02) * 100) / 100);
      setUptimeSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [nodeConnected]);

  const formatUptime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  const calculatedTier1 = refCount * 450;
  const calculatedTier2 = Math.round(refCount * 2.5 * 220);
  const calculatedTier3 = Math.round(refCount * 5 * 110);
  const totalCalculated = Math.round(
    calculatedTier1 * 0.2 + calculatedTier2 * 0.1 + calculatedTier3 * 0.05
  );

  return (
    <div className="min-h-screen bg-[#0b0f0d] text-[#f2f7f4] selection:bg-[#26c764]/25 selection:text-[#26c764] overflow-x-hidden">
      {/* Status strip */}
      <div className="border-b border-white/[0.06] bg-[#0e1310] text-xs py-2 px-4 flex items-center justify-center gap-2 text-[#83948a]">
        <span className="relative flex h-1.5 w-1.5">
          <span className="absolute inline-flex h-full w-full rounded-full bg-[#26c764] opacity-75 animate-ping" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#26c764]" />
        </span>
        <span>Epoch 1 Genesis Open</span>
        <span className="text-white/15">·</span>
        <span className="text-[#c8d3cc]">First 10,000 Pioneer Slots Earn 2.0x Boost</span>
        {netStats && netStats.operators > 0 && (
          <>
            <span className="text-white/15">·</span>
            <span className="text-[#c8d3cc]">
              {netStats.operators.toLocaleString()} operators · {netStats.onlineNodes.toLocaleString()} nodes online
            </span>
          </>
        )}
        <span className="text-white/15">·</span>
        <Link href={isLoggedIn ? dashboardHref("rewards") : authHref("signup")} className="text-[#c8d3cc] hover:text-white transition-colors">
          Referral tiers 20 / 10 / 5%
        </Link>
      </div>

      {/* Navigation */}
      <nav className="border-b border-white/[0.08] bg-[#0b0f0d]/80 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <img src="/logo.svg" alt="Aetheron" className="w-8 h-8 rounded-lg object-contain" />
            <span className="text-sm font-medium tracking-tight text-white leading-none">Aetheron</span>
          </Link>

          <div className="hidden md:flex items-center gap-8 text-sm text-[#83948a]">
            <a href="#how-it-works" className="hover:text-[#f2f7f4] transition-colors">How it works</a>
            <a href="#rewards" className="hover:text-[#f2f7f4] transition-colors">Rewards</a>
            <a href="#network" className="hover:text-[#f2f7f4] transition-colors">Network</a>
            <a href="#calculator" className="hover:text-[#f2f7f4] transition-colors">Calculator</a>
          </div>

          <div className="flex items-center gap-2">
            <a
              href="https://x.com/aetheronnode"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Aetheron Protocol on X"
              className="p-2 rounded-lg text-[#83948a] hover:text-[#f2f7f4] hover:bg-white/[0.04] transition-colors"
              title="Follow @aetheronnode on X"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
              </svg>
            </a>
            {isLoggedIn ? (
              <Link href={dashboardHref()} className="px-4 py-2 rounded-lg bg-[#26c764] text-[#041007] font-medium text-sm hover:bg-[#2fe072] transition-colors active:scale-[0.98]">
                Open dashboard
              </Link>
            ) : (
              <>
                <Link href={authHref("login")} className="text-sm px-3 py-2 rounded-lg text-[#83948a] hover:text-[#f2f7f4] transition-colors">
                  Log in
                </Link>
                <Link href={authHref("signup")} className="px-4 py-2 rounded-lg bg-[#26c764] text-[#041007] font-medium text-sm hover:bg-[#2fe072] transition-colors active:scale-[0.98]">
                  Start earning
                </Link>
              </>
            )}
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="relative px-6 pt-16 pb-20 md:pt-24 md:pb-28 overflow-hidden">
        {/* ambient ground */}
        <div className="pointer-events-none absolute inset-0 bg-grid-pattern opacity-60" />
        <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 h-[420px] w-[820px] rounded-full bg-[#26c764]/[0.07] blur-[120px]" />

        <div className="relative max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <motion.div
            className="lg:col-span-7"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease: [0.23, 1, 0.32, 1] }}
          >
            <div className="inline-flex items-center gap-2 text-sm text-[#83948a] rounded-full border border-white/[0.08] bg-white/[0.02] px-3 py-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#26c764]" />
              <span>Epoch 1 Genesis • Decentralized Web Telemetry</span>
            </div>

            <h1 className="mt-6 text-4xl sm:text-5xl md:text-6xl font-medium tracking-tight leading-[1.06]">
              Turn your idle connection into
              <br />
              <span className="text-[#26c764]">Epoch 1 rewards.</span>
            </h1>

            <p className="mt-6 text-base sm:text-lg text-[#83948a] max-w-xl leading-relaxed">
              Run the lightweight Aetheron Node to benchmark public endpoint latency,
              verify residential network stability, and accumulate Epoch 1 pioneer
              points—with zero proxy routing and 100% privacy.
            </p>

            <div className="mt-8 flex flex-col sm:flex-row gap-3">
              <a href={CHROME_STORE_URL} target="_blank" rel="noopener noreferrer" className="px-5 py-3.5 rounded-lg bg-[#26c764] text-[#041007] font-medium text-sm hover:bg-[#2fe072] transition-colors flex items-center justify-center gap-2 active:scale-[0.98]">
                <Download size={16} /> Add to Chrome <ArrowRight size={15} />
              </a>
              {isLoggedIn ? (
                <Link href={dashboardHref()} className="px-5 py-3.5 rounded-lg border border-white/[0.12] hover:bg-white/[0.04] text-sm font-medium transition-colors flex items-center justify-center active:scale-[0.98]">
                  Open dashboard
                </Link>
              ) : (
                <Link href={authHref("login")} className="px-5 py-3.5 rounded-lg border border-white/[0.12] hover:bg-white/[0.04] text-sm font-medium transition-colors flex items-center justify-center active:scale-[0.98]">
                  Log in
                </Link>
              )}
            </div>

            <p className="mt-3 text-[11px] text-[#5f6f66] max-w-xl leading-relaxed">
              Aether Points are Epoch 1 testnet &amp; loyalty points with no guaranteed cash value. No browsing data is ever read or sold.
            </p>

            <div className="mt-10 grid grid-cols-3 gap-6 border-t border-white/[0.06] pt-6 max-w-lg">
              <div>
                <div className="text-lg font-mono tabular-nums">
                  {netStats && netStats.operators > 0 ? netStats.operators.toLocaleString() : "Epoch 1"}
                </div>
                <div className="text-xs text-[#83948a] mt-1 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#26c764]" />
                  {netStats && netStats.operators > 0 ? "Operators · Live" : "Genesis · Live"}
                </div>
              </div>
              <div>
                <div className="text-lg font-mono tabular-nums">95-100%</div>
                <div className="text-xs text-[#83948a] mt-1">Residential score</div>
              </div>
              <div>
                <div className="text-lg font-mono tabular-nums">20 / 10 / 5%</div>
                <div className="text-xs text-[#83948a] mt-1">3-tier referrals</div>
              </div>
            </div>
          </motion.div>

          {/* Live extension preview — the product moment */}
          <motion.div
            className="lg:col-span-5 flex flex-col items-center justify-center"
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.8, delay: 0.1, ease: [0.23, 1, 0.32, 1] }}
          >
            <div className="w-full max-w-[360px] rounded-2xl border border-white/[0.1] bg-[#0e1310] overflow-hidden shadow-[0_24px_80px_-24px_rgba(38,199,100,0.25)]">
              <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
                  <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
                  <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
                </div>
                <span className="text-[10px] text-[#5f6f66] font-mono">aetheron-node</span>
                <span className="text-[10px] font-mono text-[#5f6f66]">v2.1</span>
              </div>

              <div className="p-5 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
                  <div className="flex items-center gap-2.5">
                    <img src="/logo.svg" alt="" className="w-7 h-7 rounded-lg object-contain" />
                    <div>
                      <div className="text-xs font-medium text-white leading-tight">Aetheron Node</div>
                      <div className="text-[10px] text-[#5f6f66]">This device</div>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono text-[#83948a] px-2 py-0.5 rounded border border-white/10">Epoch 1</span>
                </div>

                <div className="p-4 rounded-xl bg-black/30 border border-white/[0.06]">
                  <div className="flex justify-between items-center text-xs text-[#83948a]">
                    <span>Epoch 1 yield</span>
                    <span className="font-mono text-[#26c764]">+1.25 / min</span>
                  </div>
                  <div className="mt-2 text-3xl font-mono tabular-nums tracking-tight">
                    {livePoints.toFixed(2)}
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-[#c8d3cc]">
                      <span className={`w-1.5 h-1.5 rounded-full ${nodeConnected ? "bg-[#26c764]" : "bg-[#5f6f66]"}`} />
                      {nodeConnected ? "Node Connected" : "Node Paused"}
                    </span>
                    <span className="font-mono text-[10px] text-[#5f6f66]">{realIp}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="p-3 rounded-lg bg-black/20 border border-white/[0.05]">
                    <div className="text-[10px] text-[#5f6f66]">Network quality</div>
                    <div className="text-sm font-mono tabular-nums text-[#26c764] mt-1">
                      {nodeConnected ? "Residential" : "—"}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-black/20 border border-white/[0.05]">
                    <div className="text-[10px] text-[#5f6f66]">Uptime</div>
                    <div className="text-sm font-mono tabular-nums mt-1">{formatUptime(uptimeSec)}</div>
                  </div>
                </div>

                <button
                  onClick={() => setNodeConnected(!nodeConnected)}
                  className={`w-full py-3 rounded-lg text-xs font-medium flex items-center justify-center gap-2 transition-colors active:scale-[0.98] ${
                    nodeConnected
                      ? "border border-white/[0.1] text-[#c8d3cc] hover:bg-white/[0.04]"
                      : "bg-[#26c764] text-[#041007] hover:bg-[#2fe072]"
                  }`}
                >
                  <Wifi size={14} />
                  {nodeConnected ? "Pause node" : "Connect node"}
                </button>
              </div>
            </div>
            <p className="mt-3 text-[10px] text-[#5f6f66] font-mono text-center">
              Live interactive simulation • Zero proxy traffic routed
            </p>
          </motion.div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="py-24 px-6 border-t border-white/[0.08]">
        <div className="max-w-6xl mx-auto">
          <div className="max-w-2xl">
            <span className="text-sm text-[#83948a]">How it works</span>
            <h2 className="mt-3 text-3xl sm:text-4xl font-medium tracking-tight">
              Three steps to a running node
            </h2>
            <p className="mt-4 text-[#83948a] leading-relaxed">
              From install to first points in under a minute. No hardware, no configuration,
              no impact on your own browsing speed.
            </p>
          </div>

          <div className="mt-12 grid md:grid-cols-3 gap-6">
            {STEPS.map((step, i) => (
              <div
                key={step.title}
                className="group relative p-7 rounded-2xl border border-white/[0.08] bg-[#0e1310] hover:border-[#26c764]/30 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#26c764]/10 border border-[#26c764]/20 text-[#26c764]">
                    <step.icon size={20} />
                  </div>
                  <span className="text-3xl font-mono tabular-nums text-white/[0.06] group-hover:text-[#26c764]/20 transition-colors">
                    0{i + 1}
                  </span>
                </div>
                <h3 className="mt-5 font-medium text-lg">{step.title}</h3>
                <p className="mt-2 text-sm text-[#83948a] leading-relaxed">{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Rewards model */}
      <section id="rewards" className="py-24 px-6 border-t border-white/[0.08] relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 bg-grid-pattern opacity-40" />
        <div className="relative max-w-6xl mx-auto">
          <div className="max-w-2xl">
            <span className="text-sm text-[#83948a]">Rewards</span>
            <h2 className="mt-3 text-3xl sm:text-4xl font-medium tracking-tight">
              Two streams of points, one rank ladder
            </h2>
            <p className="mt-4 text-[#83948a] leading-relaxed">
              Every active second accrues points from verified uptime and measured
              connection quality. Stack them to climb from Iron to Titan.
            </p>
          </div>

          <div className="mt-12 grid md:grid-cols-2 gap-6">
            {/* Dual metric */}
            <div className="p-8 rounded-2xl border border-white/[0.08] bg-[#0e1310]">
              <h3 className="font-medium text-lg flex items-center gap-2">
                <Gauge size={18} className="text-[#26c764]" /> Dual-metric accrual
              </h3>
              <div className="mt-6 flex items-end gap-3">
                <span className="text-4xl font-mono tabular-nums text-[#26c764] leading-none">
                  <CountUp to={1.25} decimals={2} />
                </span>
                <span className="text-sm text-[#83948a] mb-1">base points / minute</span>
              </div>
              <div className="mt-6 space-y-4">
                <div className="p-4 rounded-xl bg-black/30 border border-white/[0.05]">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#c8d3cc]">Uptime points</span>
                    <span className="font-mono text-[#26c764]">1.25 / min</span>
                  </div>
                  <p className="mt-1 text-xs text-[#5f6f66]">× network quality × device multiplier</p>
                </div>
                <div className="p-4 rounded-xl bg-black/30 border border-white/[0.05]">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#c8d3cc]">Network points</span>
                    <span className="font-mono text-[#26c764]">1.50 / MB</span>
                  </div>
                  <p className="mt-1 text-xs text-[#5f6f66]">× network quality on verified uptime</p>
                </div>
              </div>
              <div className="mt-6 pt-5 border-t border-white/[0.06]">
                <div className="text-xs text-[#83948a] mb-3">Device multipliers</div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-3 rounded-lg bg-black/20 border border-white/[0.05]">
                    <Puzzle size={16} className="mx-auto text-[#83948a]" />
                    <div className="mt-1.5 text-sm font-mono">1.0×</div>
                    <div className="text-[10px] text-[#5f6f66]">Extension</div>
                  </div>
                  <div className="p-3 rounded-lg bg-black/20 border border-white/[0.05]">
                    <Monitor size={16} className="mx-auto text-[#83948a]" />
                    <div className="mt-1.5 text-sm font-mono">2.0×</div>
                    <div className="text-[10px] text-[#5f6f66]">Desktop</div>
                  </div>
                  <div className="p-3 rounded-lg bg-black/20 border border-white/[0.05]">
                    <Smartphone size={16} className="mx-auto text-[#83948a]" />
                    <div className="mt-1.5 text-sm font-mono">3.0×</div>
                    <div className="text-[10px] text-[#5f6f66]">Mobile</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Rank ladder */}
            <div className="p-8 rounded-2xl border border-white/[0.08] bg-[#0e1310]">
              <h3 className="font-medium text-lg flex items-center gap-2">
                <ShieldCheck size={18} className="text-[#26c764]" /> Rank progression
              </h3>
              <div className="mt-6 space-y-1.5">
                {RANKS.map((r) => (
                  <div
                    key={r.name}
                    className="flex items-center justify-between px-3 py-2.5 rounded-lg hover:bg-white/[0.03] transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#26c764]/70" />
                      <span className="text-sm font-medium">{r.name}</span>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="text-xs text-[#5f6f66] hidden sm:inline">{r.perk}</span>
                      <span className="text-xs font-mono tabular-nums text-[#83948a] w-20 text-right">
                        {r.pts} pts
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Network advantage */}
      <section id="network" className="py-24 px-6 border-t border-white/[0.08]">
        <div className="max-w-6xl mx-auto">
          <div className="max-w-2xl">
            <span className="text-sm text-[#83948a]">The network advantage</span>
            <h2 className="mt-3 text-3xl sm:text-4xl font-medium tracking-tight">
              Why residential uptime matters
            </h2>
            <p className="mt-4 text-[#83948a] leading-relaxed">
              Public endpoints are reachable from almost anywhere, but the latency and
              stability of a real residential connection is a far more honest signal of
              how the open web performs for everyday users than a commercial data center.
            </p>
          </div>

          <div className="mt-12 grid md:grid-cols-2 gap-6">
            <div className="p-8 rounded-2xl border border-white/[0.08] bg-[#0e1310]">
              <div className="flex items-center justify-between pb-4 border-b border-white/[0.06]">
                <h3 className="font-medium text-lg">Commercial data centers</h3>
                <span className="text-xs font-mono text-[#f85149]">0% quality</span>
              </div>
              <ul className="mt-6 space-y-4 text-sm text-[#83948a]">
                <li className="flex items-start gap-3">
                  <XCircle size={18} className="text-[#f85149] flex-shrink-0 mt-0.5" />
                  <span>Flagged by Cloudflare and Akamai IP blacklists within seconds.</span>
                </li>
                <li className="flex items-start gap-3">
                  <XCircle size={18} className="text-[#f85149] flex-shrink-0 mt-0.5" />
                  <span>Served CAPTCHAs and bot walls that skew latency measurements.</span>
                </li>
                <li className="flex items-start gap-3">
                  <XCircle size={18} className="text-[#f85149] flex-shrink-0 mt-0.5" />
                  <span>Produce latency numbers that do not reflect real users.</span>
                </li>
              </ul>
            </div>

            <div className="p-8 rounded-2xl border border-[#26c764]/30 bg-[#0e1310]">
              <div className="flex items-center justify-between pb-4 border-b border-white/[0.06]">
                <h3 className="font-medium text-lg">Aetheron residential nodes</h3>
                <span className="text-xs font-mono text-[#26c764]">95–100% quality</span>
              </div>
              <ul className="mt-6 space-y-4 text-sm text-[#c8d3cc]">
                <li className="flex items-start gap-3">
                  <CheckCircle2 size={18} className="text-[#26c764] flex-shrink-0 mt-0.5" />
                  <span>Home broadband that reflects how the open web really performs.</span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 size={18} className="text-[#26c764] flex-shrink-0 mt-0.5" />
                  <span>Only fixed public-endpoint pings — no personal data exposure.</span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 size={18} className="text-[#26c764] flex-shrink-0 mt-0.5" />
                  <span>Points that may be considered for a future Genesis snapshot, with no guaranteed value.</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Calculator */}
      <section id="calculator" className="py-24 px-6 border-t border-white/[0.08]">
        <div className="max-w-5xl mx-auto">
          <div className="max-w-2xl">
            <span className="text-sm text-[#83948a]">Network growth</span>
            <h2 className="mt-3 text-3xl sm:text-4xl font-medium tracking-tight">
              Referral earnings calculator
            </h2>
            <p className="mt-4 text-[#83948a] leading-relaxed">
              Model your commission as your network grows across Tier 1 (20%),
              Tier 2 (10%), and Tier 3 (5%).
            </p>
          </div>

          <div className="mt-12 p-8 sm:p-10 rounded-2xl border border-white/[0.08] bg-[#0e1310] space-y-8">
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <label className="text-sm font-medium">Direct referrals</label>
                <span className="text-lg font-mono tabular-nums text-[#26c764]">{refCount} operators</span>
              </div>
              <input
                type="range"
                min={2}
                max={50}
                value={refCount}
                onChange={(e) => setRefCount(Number(e.target.value))}
                className="w-full accent-[#26c764] cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-white/[0.06]">
              <div className="p-5 rounded-xl bg-black/30 border border-white/[0.05]">
                <div className="text-xs text-[#83948a]">Tier 1 · 20%</div>
                <div className="mt-2 text-2xl font-mono tabular-nums">+{Math.round(calculatedTier1 * 0.2)} pts</div>
                <div className="text-[11px] text-[#5f6f66] mt-1">{refCount} direct invites</div>
              </div>
              <div className="p-5 rounded-xl bg-black/30 border border-white/[0.05]">
                <div className="text-xs text-[#83948a]">Tier 2 · 10%</div>
                <div className="mt-2 text-2xl font-mono tabular-nums">+{Math.round(calculatedTier2 * 0.1)} pts</div>
                <div className="text-[11px] text-[#5f6f66] mt-1">~{Math.round(refCount * 2.5)} sub-invites</div>
              </div>
              <div className="p-5 rounded-xl bg-black/30 border border-white/[0.05]">
                <div className="text-xs text-[#83948a]">Tier 3 · 5%</div>
                <div className="mt-2 text-2xl font-mono tabular-nums">+{Math.round(calculatedTier3 * 0.05)} pts</div>
                <div className="text-[11px] text-[#5f6f66] mt-1">~{Math.round(refCount * 5)} extended</div>
              </div>
            </div>

            <div className="p-6 rounded-xl border border-[#26c764]/30 bg-[#0e1310] flex flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                <span className="text-xs text-[#83948a]">Estimated epoch commission</span>
                <div className="mt-1 text-3xl font-mono tabular-nums">
                  +{totalCalculated.toLocaleString()} <span className="text-base text-[#83948a]">pts / epoch</span>
                </div>
              </div>
              <Link href={authHref("signup")} className="px-6 py-3 rounded-lg bg-[#26c764] text-[#041007] font-medium text-sm hover:bg-[#2fe072] transition-colors active:scale-[0.98]">
                Get your referral link
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Privacy */}
      <section id="privacy" className="py-24 px-6 border-t border-white/[0.08]">
        <div className="max-w-5xl mx-auto">
          <div className="max-w-2xl">
            <span className="text-sm text-[#83948a]">Privacy</span>
            <h2 className="mt-3 text-3xl sm:text-4xl font-medium tracking-tight">
              What Aetheron measures, and what it never sees
            </h2>
            <p className="mt-4 text-[#83948a] leading-relaxed">
              Only a fixed allowlist of public endpoints is ever contacted. Packets and
              browser storage are never inspected.
            </p>
          </div>

          <div className="mt-12 grid md:grid-cols-2 gap-6">
            <div className="p-6 rounded-2xl border border-white/[0.08] bg-[#0e1310]">
              <h3 className="font-medium flex items-center gap-2">
                <CheckCircle2 size={18} className="text-[#26c764]" />
                What gets measured
              </h3>
              <ul className="mt-4 space-y-3 text-sm text-[#83948a]">
                <li>Continuous residential uptime while the node is connected.</li>
                <li>Latency and stability against a small, fixed public-endpoint allowlist.</li>
                <li>Basic residential IP classification for eligibility.</li>
              </ul>
            </div>

            <div className="p-6 rounded-2xl border border-white/[0.08] bg-[#0e1310]">
              <h3 className="font-medium flex items-center gap-2">
                <Lock size={18} className="text-[#26c764]" />
                What it never accesses
              </h3>
              <ul className="mt-4 space-y-3 text-sm text-[#83948a]">
                <li>Your browsing history, bookmarks, or tabs.</li>
                <li>Passwords, cookies, sessions, or private tokens.</li>
                <li>Local files, system memory, or other devices.</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="py-24 px-6 border-t border-white/[0.08]">
        <div className="max-w-3xl mx-auto">
          <div className="max-w-2xl">
            <span className="text-sm text-[#83948a]">FAQ</span>
            <h2 className="mt-3 text-3xl sm:text-4xl font-medium tracking-tight">
              Questions, answered
            </h2>
          </div>

          <div className="mt-10 divide-y divide-white/[0.06] border-y border-white/[0.06]">
            {FAQS.map((faq, i) => (
              <div key={faq.q}>
                <button
                  onClick={() => setOpenFaq(openFaq === i ? null : i)}
                  className="w-full flex items-center justify-between gap-4 py-5 text-left group"
                >
                  <span className="font-medium group-hover:text-[#26c764] transition-colors">{faq.q}</span>
                  <ChevronDown
                    size={18}
                    className={`text-[#83948a] flex-shrink-0 transition-transform duration-300 ${
                      openFaq === i ? "rotate-180 text-[#26c764]" : ""
                    }`}
                  />
                </button>
                <div
                  className={`grid transition-all duration-300 ease-out ${
                    openFaq === i ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                  }`}
                >
                  <div className="overflow-hidden">
                    <p className="pb-5 text-sm text-[#83948a] leading-relaxed max-w-2xl">{faq.a}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA band */}
      <section className="px-6 py-20 border-t border-white/[0.08]">
        <div className="max-w-5xl mx-auto rounded-3xl border border-[#26c764]/25 bg-gradient-to-b from-[#0e1310] to-[#0b0f0d] p-10 sm:p-14 text-center relative overflow-hidden">
          <div className="pointer-events-none absolute -bottom-32 left-1/2 -translate-x-1/2 h-[300px] w-[600px] rounded-full bg-[#26c764]/[0.08] blur-[100px]" />
          <div className="relative">
            <h2 className="text-3xl sm:text-4xl font-medium tracking-tight">
              Put your idle connection to work
            </h2>
            <p className="mt-4 text-[#83948a] max-w-xl mx-auto leading-relaxed">
              Join Epoch 1 and start earning points for the uptime your connection already provides.
            </p>
            <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
              <a href={CHROME_STORE_URL} target="_blank" rel="noopener noreferrer" className="px-6 py-3.5 rounded-lg bg-[#26c764] text-[#041007] font-medium text-sm hover:bg-[#2fe072] transition-colors flex items-center justify-center gap-2 active:scale-[0.98]">
                <Download size={16} /> Add to Chrome <ArrowRight size={15} />
              </a>
              {isLoggedIn ? (
                <Link href={dashboardHref()} className="px-6 py-3.5 rounded-lg border border-white/[0.12] hover:bg-white/[0.04] text-sm font-medium transition-colors flex items-center justify-center active:scale-[0.98]">
                  Open dashboard
                </Link>
              ) : (
                <Link href={authHref("signup")} className="px-6 py-3.5 rounded-lg border border-white/[0.12] hover:bg-white/[0.04] text-sm font-medium transition-colors flex items-center justify-center active:scale-[0.98]">
                  Create account
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Compliance & Transparency Disclosure */}
      <section className="py-10 px-6 border-t border-white/[0.08] bg-[#0b0f0d]/60">
        <div className="max-w-3xl mx-auto space-y-3 text-xs text-[#83948a] leading-relaxed">
          <h2 className="text-sm font-semibold text-[#f2f7f4]">Transparency &amp; Compliance</h2>
          <p>
            <strong className="text-[#c8d3cc]">What the node does:</strong> the Aetheron Node measures
            your residential network uptime and the latency and stability of a small, fixed allowlist
            of public endpoints, for decentralized web-reliability benchmarking.
          </p>
          <p>
            <strong className="text-[#c8d3cc]">What it never touches:</strong> it never reads your
            browsing history, cookies, page contents, or personal traffic, and it never proxies,
            tunnels, or routes your connection.
          </p>
          <p>
            <strong className="text-[#c8d3cc]">Points disclaimer:</strong> Aether Points are Epoch 1
            testnet/loyalty points with no guaranteed cash or token value.
          </p>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-12 px-6 border-t border-white/[0.08]">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6 text-sm text-[#83948a]">
          <div className="flex items-center gap-3">
            <img src="/logo.svg" alt="" className="w-8 h-8 rounded-lg object-contain" />
            <span>© 2026 Aetheron Protocol</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-6">
            {isLoggedIn && (
              <>
                <Link href={dashboardHref()} className="hover:text-white transition-colors">Dashboard</Link>
                <Link href={dashboardHref("rewards")} className="hover:text-white transition-colors">Referrals</Link>
              </>
            )}
            <Link href="/privacy" className="hover:text-white transition-colors">Privacy</Link>
            <Link href="/terms" className="hover:text-white transition-colors">Terms</Link>
            <a href="https://x.com/aetheronnode" target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">X (@aetheronnode)</a>
            <a href={CHROME_STORE_URL} target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">Chrome Web Store</a>
            {!isLoggedIn && (
              <>
                <Link href={authHref("login")} className="hover:text-white transition-colors">Log in</Link>
                <Link href={authHref("signup")} className="text-[#26c764] hover:underline">Launch node</Link>
              </>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}