import Link from "next/link";
import { Shield, Lock, EyeOff, Server, CheckCircle2, ArrowLeft } from "lucide-react";
import { dashboardHref } from "@/lib/appUrl";

export const metadata = {
  title: "Privacy Policy — Aetheron Node & Web Reliability Protocol",
  description:
    "Official Privacy Policy for Aetheron Node Chrome Extension and decentralized web-reliability protocol. Zero proxying, zero browsing inspection.",
  alternates: {
    canonical: "https://aetheronnode.com/privacy",
  },
  openGraph: {
    title: "Privacy Policy — Aetheron Node & Web Reliability Protocol",
    description: "Learn about Aetheron's zero-proxy architecture and zero-user-data privacy guarantees.",
    url: "https://aetheronnode.com/privacy",
    siteName: "Aetheron Protocol",
    images: [
      {
        url: "https://aetheronnode.com/og-image.png",
        width: 1200,
        height: 630,
        alt: "Aetheron Node Privacy Policy",
      },
    ],
    type: "article",
  },
  twitter: {
    card: "summary_large_image",
    title: "Privacy Policy — Aetheron Node",
    description: "Zero proxying and zero user-data collection in Aetheron Node.",
    images: ["https://aetheronnode.com/og-image.png"],
  },
};

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-[#070b09] text-white flex flex-col justify-between selection:bg-[#26c764]/30 selection:text-[#26c764]">
      {/* Navigation Bar */}
      <header className="border-b border-white/[0.08] bg-[#0c120f]/80 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 font-bold tracking-tight text-white hover:opacity-80 transition-opacity">
            <img src="/logo.svg" alt="Aetheron Protocol" className="w-8 h-8 rounded-lg object-contain" />
            <span className="font-mono text-sm tracking-wide">AETHERON <span className="text-[#26c764]">PROTOCOL</span></span>
          </Link>
          <Link
            href={dashboardHref()}
            className="text-xs font-medium px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-[#849389] hover:text-white border border-white/10 transition-colors flex items-center gap-1.5"
          >
            <ArrowLeft size={14} /> Back to Dashboard
          </Link>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto px-6 py-12 space-y-10">
        <div>
          <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            Chrome Web Store Compliance
          </span>
          <h1 className="text-3xl font-extrabold tracking-tight mt-3 text-white">Privacy Policy for Aetheron Node</h1>
          <p className="text-sm text-[#849389] mt-2 font-mono">Effective Date: November 28, 2026 • Version 2.1.1</p>
        </div>

        {/* Core Commitments Box */}
        <div className="p-6 rounded-2xl bg-[#0e1612] border border-emerald-500/20 space-y-4">
          <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Lock size={16} className="text-[#26c764]" />
            Core Privacy Commitments
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
            <div className="p-4 rounded-xl bg-black/40 border border-white/5 space-y-1.5">
              <EyeOff size={20} className="text-[#26c764]" />
              <div className="text-xs font-bold text-white">Zero Browsing Data</div>
              <p className="text-[11px] text-[#849389] leading-relaxed">We never inspect, record, or transmit your search history, URLs visited, or web activity.</p>
            </div>
            <div className="p-4 rounded-xl bg-black/40 border border-white/5 space-y-1.5">
              <Server size={20} className="text-blue-400" />
              <div className="text-xs font-bold text-white">Safe Benchmarking Only</div>
              <p className="text-[11px] text-[#849389] leading-relaxed">The node only measures latency and stability against a fixed allowlist of public endpoints. It never proxies, tunnels, or routes your traffic.</p>
            </div>
            <div className="p-4 rounded-xl bg-black/40 border border-white/5 space-y-1.5">
              <Shield size={20} className="text-purple-400" />
              <div className="text-xs font-bold text-white">No Data Sale</div>
              <p className="text-[11px] text-[#849389] leading-relaxed">We do not sell, rent, or monetize your personal identity to any third-party brokers or advertisers.</p>
            </div>
          </div>
        </div>

        {/* Section 1: Single Purpose */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-white">1. Single Purpose Specification</h2>
          <p className="text-sm text-[#849389] leading-relaxed">
            The single purpose of the Aetheron Node Chrome Extension is to let registered users connect their computer as a decentralized web-reliability node that measures residential network uptime and the latency/stability of a small allowlist of public endpoints, and to monitor their real-time Epoch 1 Genesis node telemetry and rewards.
          </p>
        </section>

        {/* Section 2: Data Collection Disclosures */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-white">2. Information We Collect</h2>
          <p className="text-sm text-[#849389] leading-relaxed">
            Aetheron operates under strict data minimization guidelines. We only collect the minimal information necessary to authenticate your node and record your Epoch Points:
          </p>
          <ul className="space-y-2 text-sm text-[#849389]">
            <li className="flex items-start gap-2">
              <CheckCircle2 size={16} className="text-[#26c764] shrink-0 mt-0.5" />
              <span><strong className="text-white">Authentication Information:</strong> Your registered email address and cryptographic session token required to link your extension with your Web Dashboard rewards balance.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 size={16} className="text-[#26c764] shrink-0 mt-0.5" />
              <span><strong className="text-white">Node Telemetry Counters:</strong> Uptime seconds, measured round-trip latency and packet stability against our public endpoint allowlist, and network quality score (residential vs. datacenter) needed to compute accurate Epoch Points.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 size={16} className="text-[#26c764] shrink-0 mt-0.5" />
              <span><strong className="text-white">Public IP Classification:</strong> Your public IP type is verified strictly to validate residential eligibility for the 1.0x Uptime Rate multiplier.</span>
            </li>
          </ul>
        </section>

        {/* Section 3: Chrome Permissions Justifications */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-white">3. Justification for Chrome Permissions</h2>
          <div className="space-y-3">
            <div className="p-4 rounded-xl bg-[#0c120f] border border-white/5 space-y-1">
              <span className="text-xs font-mono font-bold text-[#26c764]">&apos;storage&apos; Permission:</span>
              <p className="text-xs text-[#849389] leading-relaxed">
                Required to persist your authentication session token, node online/offline toggle state, and local telemetry counters locally in your browser between sessions.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#0c120f] border border-white/5 space-y-1">
              <span className="text-xs font-mono font-bold text-[#26c764]">&apos;alarms&apos; Permission:</span>
              <p className="text-xs text-[#849389] leading-relaxed">
                Used as the Manifest V3 keepalive to trigger periodic background telemetry heartbeats (every 60 seconds with jitter) that sync your uptime and latency metrics with the server while the node is actively connected.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-[#0c120f] border border-white/5 space-y-1">
              <span className="text-xs font-mono font-bold text-[#26c764]">Host Permissions (*.aetheronnode.com, *.supabase.co):</span>
              <p className="text-xs text-[#849389] leading-relaxed">
                Required to transmit node status queries and telemetry heartbeats strictly to our authenticated backend API on aetheronnode.com, and to refresh your Supabase authentication session. No other hosts are contacted.
              </p>
            </div>
          </div>
        </section>

        {/* Section 4: What We Never Collect */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-white">4. Information We Do NOT Collect</h2>
          <p className="text-sm text-[#849389]">
            Aetheron Node explicitly certifies that it does NOT collect, inspect, store, or sell:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#849389]">
            <div className="p-3 rounded-lg bg-black/30 border border-white/5">• Browsing history or search queries</div>
            <div className="p-3 rounded-lg bg-black/30 border border-white/5">• Keystrokes, passwords, or form entries</div>
            <div className="p-3 rounded-lg bg-black/30 border border-white/5">• Cookies or session data from other websites</div>
            <div className="p-3 rounded-lg bg-black/30 border border-white/5">• Personal communications or email contents</div>
            <div className="p-3 rounded-lg bg-black/30 border border-white/5">• Financial, payment, or credit information</div>
            <div className="p-3 rounded-lg bg-black/30 border border-white/5">• Health, medical, or biometric data</div>
          </div>
        </section>

        {/* Section 5: Points Disclaimer */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-white">5. Epoch 1, Aether Points &amp; Pioneer Boost Disclosure</h2>
          <p className="text-sm text-[#849389] leading-relaxed">
            <strong className="text-white">EPOCH 1:</strong> Aether Points are Epoch 1 testnet/loyalty points with no guaranteed cash value.
            The first 10,000 accounts earn a <strong className="text-[#26c764]">2.0x Pioneer Boost</strong> on uptime points until 31 December 2026.
          </p>
          <p className="text-sm text-[#849389] leading-relaxed">
            Points are awarded for measured node uptime and public-endpoint latency benchmarking for testing and
            loyalty engagement only, carry no guaranteed cash or token value, and do not represent any investment,
            security, or promise of future compensation. Full rules are governed by our{" "}
            <Link href="/terms" className="text-[#26c764] hover:underline">Terms &amp; Conditions</Link>.
          </p>
        </section>

        {/* Section 6: Contact & Inquiries */}
        <section className="space-y-3 pt-4 border-t border-white/[0.08]">
          <h2 className="text-lg font-bold text-white">6. Contact &amp; Support</h2>
          <p className="text-sm text-[#849389]">
            If you have questions about this Privacy Policy or wish to request data deletion, contact us at:
          </p>
          <p className="text-sm font-mono text-emerald-400">
            support@aetheronnode.com • https://aetheronnode.com
          </p>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-white/[0.08] py-8 text-center text-xs text-[#849389]">
        <div className="max-w-5xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p>© 2026 Aetheron Protocol Foundation. All rights reserved.</p>
          <div className="flex items-center gap-6">
            <Link href="/privacy" className="hover:text-white transition-colors underline">Privacy Policy</Link>
            <Link href="/terms" className="hover:text-white transition-colors">Terms &amp; Conditions</Link>
            <a href="https://x.com/aetheronnode" target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">X (@aetheronnode)</a>
            <Link href={dashboardHref()} className="hover:text-white transition-colors">Web Portal</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
