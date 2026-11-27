"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { 
  Network, 
  ShieldCheck, 
  ArrowRight, 
  Download, 
  Wifi, 
  CheckCircle2, 
  XCircle,
  Users, 
  Sparkles,
  Wallet,
  Globe2,
  Lock,
  ChevronRight,
  Sliders,
  ExternalLink
} from "lucide-react";

export default function LandingPage() {
  const [nodeConnected, setNodeConnected] = useState(false);
  const [livePoints, setLivePoints] = useState(0);
  const [uptimeSec, setUptimeSec] = useState(0);
  const [refCount, setRefCount] = useState(10);
  const [realIp, setRealIp] = useState("192.168.1.166");

  // Sync with live node API on mount
  useEffect(() => {
    fetch("/api/node/status")
      .then((res) => res.json())
      .then((data) => {
        if (data.node) {
          setNodeConnected(data.node.isConnected);
          setLivePoints(data.node.epochEarnings || 0);
          setUptimeSec(data.node.uptimeSeconds || 0);
          setRealIp(data.node.ipAddress || "192.168.1.166");
        }
      })
      .catch(() => {});
  }, []);

  // Real-time ticker when node is connected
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
    return `0:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  // Referral Calculator logic
  const calculatedTier1 = refCount * 450;
  const calculatedTier2 = Math.round(refCount * 2.5 * 220);
  const calculatedTier3 = Math.round(refCount * 5 * 110);
  const totalCalculated = Math.round(calculatedTier1 * 0.2 + calculatedTier2 * 0.1 + calculatedTier3 * 0.05);

  return (
    <div className="min-h-screen bg-[#090c0a] text-[#f5fbf7] selection:bg-[#26c764]/25 selection:text-[#26c764] overflow-x-hidden">
      {/* Top Protocol Status Bar */}
      <div className="bg-[#111613] border-b border-white/[0.08] text-xs py-2 px-4 text-center flex items-center justify-center gap-2 font-medium">
        <span className="w-2 h-2 rounded-full bg-[#26c764] animate-pulse" />
        <span className="text-[#849389]">Epoch 1 Genesis Live • 2.4M+ Verified Nodes Across 190 Countries</span>
        <span className="text-white/[0.2]">|</span>
        <Link href="/dashboard/rewards" className="text-[#26c764] hover:underline font-semibold flex items-center gap-1">
          3-Tier Referrals Active (20% / 10% / 5%) &rarr;
        </Link>
      </div>

      {/* Main Navigation */}
      <nav className="border-b border-white/[0.08] bg-[#090c0a]/80 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-6 h-20 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3 group">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#26c764] to-[#15803d] flex items-center justify-center text-[#041007] shadow-[0_0_20px_rgba(38,199,100,0.35)] font-black text-lg">
              Æ
            </div>
            <div>
              <span className="text-base font-extrabold tracking-tight text-white block leading-none">Aetheron</span>
              <span className="text-[11px] text-[#26c764] font-semibold tracking-wider uppercase">Protocol</span>
            </div>
          </Link>
          
          <div className="hidden md:flex items-center gap-8 text-sm">
            <a href="#how-it-works" className="text-[#849389] hover:text-white transition-colors font-medium">How It Works</a>
            <a href="#residential-vs-datacenter" className="text-[#849389] hover:text-white transition-colors font-medium">The DePIN Advantage</a>
            <a href="#calculator" className="text-[#849389] hover:text-white transition-colors font-medium">Earnings Calculator</a>
            <a href="#privacy" className="text-[#849389] hover:text-white transition-colors font-medium">Zero-Knowledge Privacy</a>
          </div>

          <div className="flex items-center gap-3">
            <Link 
              href="/dashboard" 
              className="text-xs font-semibold px-4 py-2.5 rounded-xl text-[#849389] hover:text-white hover:bg-white/5 transition-all"
            >
              Dashboard
            </Link>
            <Link 
              href="/signup" 
              className="px-5 py-2.5 rounded-xl bg-[#26c764] text-[#041007] font-bold text-xs hover:bg-[#2fe072] transition-all shadow-[0_0_20px_rgba(38,199,100,0.3)] active:scale-95"
            >
              Start Earning
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero Section: Split Screen with Real Interactive Extension UI */}
      <section className="relative pt-16 pb-24 md:pt-24 md:pb-32 px-6">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[800px] h-[450px] bg-[radial-gradient(ellipse_at_top,rgba(38,199,100,0.15),transparent_70%)] pointer-events-none" />

        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 items-center relative z-10">
          {/* Left Column: Authoritative Copy */}
          <div className="lg:col-span-7 space-y-6 text-center lg:text-left">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#111613] border border-white/10 text-[#26c764] text-xs font-semibold">
              <Sparkles size={14} />
              <span>Decentralized AI bandwidth protocol</span>
            </div>

            <h1 className="text-4xl sm:text-6xl md:text-7xl font-extrabold tracking-tight leading-[1.05] text-white">
              Get paid for the <br />
              <span className="text-[#26c764]">
                internet you don&apos;t use.
              </span>
            </h1>

            <p className="text-base sm:text-lg text-[#849389] max-w-xl mx-auto lg:mx-0 leading-relaxed">
              AI labs require raw public web data to train frontier models. Aetheron routes those requests through your unused home bandwidth. You earn rewards, verify on Solana, and keep your personal data 100% private.
            </p>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-4">
              <Link 
                href="/signup" 
                className="w-full sm:w-auto px-7 py-3.5 rounded-xl bg-[#26c764] text-[#041007] font-bold text-sm hover:bg-[#2fe072] transition-colors flex items-center justify-center gap-2 active:scale-[0.98]"
              >
                Download Chrome Extension <ArrowRight size={16} />
              </Link>
              <Link 
                href="/dashboard" 
                className="w-full sm:w-auto px-6 py-3.5 rounded-xl bg-[#111613] border border-white/10 hover:border-[#26c764]/40 hover:bg-[#161d18] transition-colors flex items-center justify-center gap-2 text-sm font-semibold"
              >
                Launch Web Portal &rarr;
              </Link>
            </div>

            {/* Quick Proof Points */}
            <div className="pt-6 grid grid-cols-3 gap-4 border-t border-white/[0.08] max-w-lg mx-auto lg:mx-0 text-left">
              <div>
                <div className="text-xl font-bold font-mono text-white">2.4M+</div>
                <div className="text-[11px] text-[#849389] uppercase tracking-wider mt-0.5">Verified Nodes</div>
              </div>
              <div>
                <div className="text-xl font-bold font-mono text-[#26c764]">95-100%</div>
                <div className="text-[11px] text-[#849389] uppercase tracking-wider mt-0.5">Residential Score</div>
              </div>
              <div>
                <div className="text-xl font-bold font-mono text-white">20% / 10% / 5%</div>
                <div className="text-[11px] text-[#849389] uppercase tracking-wider mt-0.5">3-Tier Referrals</div>
              </div>
            </div>
          </div>

          {/* Right Column: Live Interactive Aetheron Extension in Browser Frame */}
          <div className="lg:col-span-5 flex justify-center">
            <div className="w-full max-w-[370px] rounded-2xl bg-[#090c0a] border border-white/[0.12] overflow-hidden relative">
              {/* Fake Chrome Browser Tab Header */}
              <div className="bg-[#111613] px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-white/20" />
                  <div className="w-2.5 h-2.5 rounded-full bg-white/20" />
                  <div className="w-2.5 h-2.5 rounded-full bg-white/20" />
                </div>
                <div className="px-3 py-1 rounded bg-black/40 text-[10px] text-[#849389] font-mono border border-white/5">
                  chrome-extension://aetheron-node
                </div>
                <span className="text-[10px] font-bold text-[#26c764] font-mono">LIVE SYNC</span>
              </div>

              {/* Extension UI Inside */}
              <div className="p-5 space-y-4 bg-[#111613]">
                {/* Node Brand & Account Header */}
                <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-[#26c764] flex items-center justify-center text-[#041007] font-bold text-sm">
                      Æ
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">Aetheron Node</div>
                      <div className="text-[10px] text-[#849389]">operator@residential.ip</div>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white/5 text-[#26c764] border border-white/10 font-mono">
                    Epoch 1
                  </span>
                </div>

                {/* Live Epoch Earnings Card */}
                <div className="p-4 rounded-xl bg-black/40 border border-white/[0.08] space-y-2">
                  <div className="flex justify-between items-center text-xs text-[#849389]">
                    <span>Epoch 1 Yield</span>
                    <span className="text-[#26c764] font-semibold font-mono">+1.25/m rate</span>
                  </div>
                  <div className="text-3xl font-bold font-mono tracking-tight text-white">
                    {livePoints.toFixed(2)}
                  </div>
                  <div className={`p-2 rounded-lg border text-xs font-medium flex items-center justify-between transition-colors ${
                    nodeConnected 
                      ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" 
                      : "bg-white/5 text-[#849389] border-white/10"
                  }`}>
                    <div className="flex items-center gap-2">
                      <span className={`w-1.5 h-1.5 rounded-full ${nodeConnected ? "bg-[#26c764] animate-pulse" : "bg-muted-foreground"}`} />
                      <span>{nodeConnected ? "Routing Web Bandwidth" : "Node Paused"}</span>
                    </div>
                    <span className="text-[10px] opacity-75 font-mono">{realIp}</span>
                  </div>
                </div>

                {/* Live Node Metrics */}
                <div className="grid grid-cols-2 gap-2 text-left">
                  <div className="p-2.5 rounded-lg bg-black/20 border border-white/5 space-y-0.5">
                    <div className="text-[10px] text-[#849389]">Network Quality</div>
                    <div className="text-xs font-bold text-[#26c764] font-mono">95% Residential</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-black/20 border border-white/5 space-y-0.5">
                    <div className="text-[10px] text-[#849389]">Uptime Clock</div>
                    <div className="text-xs font-bold font-mono text-white">{formatUptime(uptimeSec)}</div>
                  </div>
                </div>

                {/* Interactive Connect Button */}
                <button
                  onClick={() => setNodeConnected(!nodeConnected)}
                  className={`w-full py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-colors active:scale-[0.98] ${
                    nodeConnected
                      ? "bg-rose-500/15 text-rose-300 border border-rose-500/25 hover:bg-rose-500/25"
                      : "bg-[#26c764] text-[#041007] hover:bg-[#2fe072]"
                  }`}
                >
                  <Wifi size={14} />
                  {nodeConnected ? "Pause Node (Disconnect)" : "Connect Node & Start Earning"}
                </button>

                <p className="text-[10px] text-center text-[#849389]">
                  Interactive preview connected to local node telemetry
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Why Residential IP Matters (Technical Proof) */}
      <section id="residential-vs-datacenter" className="py-24 px-6 border-t border-white/[0.08] bg-[#111613]/50">
        <div className="max-w-6xl mx-auto space-y-16">
          <div className="text-center space-y-3">
            <span className="text-xs font-bold text-[#26c764] tracking-widest uppercase">The DePIN Advantage</span>
            <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white">
              Why AI Labs Need Your Home Internet
            </h2>
            <p className="text-sm sm:text-base text-[#849389] max-w-2xl mx-auto leading-relaxed">
              Over 90% of web scraping requests made from commercial data centers are blocked by Cloudflare, Akamai, and anti-bot firewalls. Residential IPs provide clean, organic web access.
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-8">
            {/* Commercial Data Centers (Fails) */}
            <div className="p-8 rounded-3xl bg-[#090c0a] border border-[#f85149]/20 space-y-6">
              <div className="flex items-center justify-between pb-4 border-b border-white/5">
                <h3 className="font-bold text-lg text-white">Commercial Data Centers</h3>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#f85149]/15 text-[#f85149] font-bold border border-[#f85149]/30">
                  0% Quality Score
                </span>
              </div>
              <ul className="space-y-3 text-sm text-[#849389]">
                <li className="flex items-start gap-3">
                  <XCircle size={18} className="text-[#f85149] flex-shrink-0 mt-0.5" />
                  <span>Flagged by Cloudflare &amp; Akamai IP blacklists within seconds.</span>
                </li>
                <li className="flex items-start gap-3">
                  <XCircle size={18} className="text-[#f85149] flex-shrink-0 mt-0.5" />
                  <span>Served CAPTCHAs, bot walls, and corrupted training data.</span>
                </li>
                <li className="flex items-start gap-3">
                  <XCircle size={18} className="text-[#f85149] flex-shrink-0 mt-0.5" />
                  <span>Causes AI models to hallucinate or lack real-time web awareness.</span>
                </li>
              </ul>
            </div>

            {/* Aetheron Residential Nodes (Succeeds) */}
            <div className="p-8 rounded-3xl bg-[#090c0a] border border-[#26c764]/30 shadow-[0_0_35px_rgba(38,199,100,0.15)] space-y-6">
              <div className="flex items-center justify-between pb-4 border-b border-white/5">
                <h3 className="font-bold text-lg text-white">Aetheron Residential Nodes</h3>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#26c764]/15 text-[#26c764] font-bold border border-[#26c764]/30">
                  95-100% Quality Score
                </span>
              </div>
              <ul className="space-y-3 text-sm text-white">
                <li className="flex items-start gap-3">
                  <CheckCircle2 size={18} className="text-[#26c764] flex-shrink-0 mt-0.5" />
                  <span>Authentic home broadband routes that pass anti-bot heuristics cleanly.</span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 size={18} className="text-[#26c764] flex-shrink-0 mt-0.5" />
                  <span>Encrypted public web requests executed with zero personal data leakage.</span>
                </li>
                <li className="flex items-start gap-3">
                  <CheckCircle2 size={18} className="text-[#26c764] flex-shrink-0 mt-0.5" />
                  <span>Direct passive points rewards convertible toward token allocations on Solana.</span>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Interactive 3-Tier Earnings Calculator */}
      <section id="calculator" className="py-24 px-6 border-t border-white/[0.08]">
        <div className="max-w-5xl mx-auto space-y-12">
          <div className="text-center space-y-3">
            <span className="text-xs font-bold text-[#26c764] tracking-widest uppercase">Network Growth Math</span>
            <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white">
              3-Tier Referral Family Tree Calculator
            </h2>
            <p className="text-sm sm:text-base text-[#849389] max-w-xl mx-auto">
              Simulate your passive commission as your network scales across Tier 1 (20%), Tier 2 (10%), and Tier 3 (5%).
            </p>
          </div>

          <div className="p-8 sm:p-10 rounded-3xl bg-[#111613] border border-white/10 space-y-8">
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <label className="text-sm font-bold text-white">Direct Referrals (Tier 1 Invites):</label>
                <span className="text-xl font-bold font-mono text-[#26c764]">{refCount} Operators</span>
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

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-4 border-t border-white/10">
              <div className="p-5 rounded-2xl bg-black/40 border border-white/5 space-y-1">
                <div className="text-xs text-[#849389] uppercase font-semibold">Tier 1 (20% Cut)</div>
                <div className="text-2xl font-bold font-mono text-white">+{Math.round(calculatedTier1 * 0.2)} pts</div>
                <div className="text-[11px] text-[#849389]">{refCount} Direct Invites</div>
              </div>

              <div className="p-5 rounded-2xl bg-black/40 border border-white/5 space-y-1">
                <div className="text-xs text-[#849389] uppercase font-semibold">Tier 2 (10% Cut)</div>
                <div className="text-2xl font-bold font-mono text-white">+{Math.round(calculatedTier2 * 0.1)} pts</div>
                <div className="text-[11px] text-[#849389]">~{Math.round(refCount * 2.5)} Sub-Invites</div>
              </div>

              <div className="p-5 rounded-2xl bg-black/40 border border-white/5 space-y-1">
                <div className="text-xs text-[#849389] uppercase font-semibold">Tier 3 (5% Cut)</div>
                <div className="text-2xl font-bold font-mono text-white">+{Math.round(calculatedTier3 * 0.05)} pts</div>
                <div className="text-[11px] text-[#849389]">~{Math.round(refCount * 5)} Extended Network</div>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-gradient-to-r from-[#26c764]/15 to-transparent border border-[#26c764]/30 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div>
                <span className="text-xs font-bold uppercase text-[#26c764]">Estimated Epoch Commission</span>
                <div className="text-3xl sm:text-4xl font-black font-mono text-white">
                  +{totalCalculated.toLocaleString()} Points / Epoch
                </div>
              </div>
              <Link 
                href="/signup" 
                className="px-6 py-3 rounded-xl bg-[#26c764] text-[#041007] font-bold text-xs hover:bg-[#2fe072] transition-all shadow-[0_0_20px_rgba(38,199,100,0.3)]"
              >
                Get Your Referral Link
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: Zero-Knowledge Privacy Guarantee */}
      <section id="privacy" className="py-24 px-6 border-t border-white/[0.08] bg-[#111613]/50">
        <div className="max-w-5xl mx-auto space-y-12">
          <div className="text-center space-y-3">
            <span className="text-xs font-bold text-[#26c764] tracking-widest uppercase">Zero Compromise</span>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
              What Aetheron Sees vs What Remains Private
            </h2>
            <p className="text-sm text-[#849389] max-w-lg mx-auto">
              Aetheron never inspects user packets or browser storage. Only unused network throughput is utilized.
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-8">
            <div className="p-6 rounded-2xl bg-[#090c0a] border border-white/10 space-y-4">
              <h3 className="font-bold text-base text-white flex items-center gap-2">
                <CheckCircle2 size={18} className="text-[#26c764]" />
                What Aetheron Node Routes:
              </h3>
              <ul className="space-y-2 text-xs text-[#849389]">
                <li className="flex items-center gap-2">• Encrypted public web pages (e.g., Wikipedia articles, public forum threads).</li>
                <li className="flex items-center gap-2">• Search index requests for academic AI training benchmarks.</li>
                <li className="flex items-center gap-2">• Basic ping and residential latency verification metrics.</li>
              </ul>
            </div>

            <div className="p-6 rounded-2xl bg-[#090c0a] border border-white/10 space-y-4">
              <h3 className="font-bold text-base text-white flex items-center gap-2">
                <Lock size={18} className="text-[#26c764]" />
                What Aetheron NEVER Has Access To:
              </h3>
              <ul className="space-y-2 text-xs text-[#849389]">
                <li className="flex items-center gap-2">• Your personal browsing history, bookmarks, or tabs.</li>
                <li className="flex items-center gap-2">• Passwords, login cookies, sessions, or private tokens.</li>
                <li className="flex items-center gap-2">• Local hard drive files, system memory, or personal network devices.</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-16 px-6 border-t border-white/[0.08] bg-[#090c0a]">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-8 text-xs text-[#849389]">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#26c764] flex items-center justify-center text-black font-extrabold text-sm">
              Æ
            </div>
            <span>&copy; 2026 Aetheron Protocol. The AI Data Layer Owned by the People.</span>
          </div>

          <div className="flex items-center gap-6">
            <Link href="/dashboard" className="hover:text-white transition-colors">Node Dashboard</Link>
            <Link href="/dashboard/rewards" className="hover:text-white transition-colors">Referral Family Tree</Link>
            <Link href="/dashboard/profile" className="hover:text-white transition-colors">Web3 Wallet</Link>
            <Link href="/login" className="hover:text-white transition-colors">Sign In</Link>
            <Link href="/signup" className="text-[#26c764] hover:underline font-bold">Launch Node</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
