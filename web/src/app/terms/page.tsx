import Link from "next/link";
import { Scale, Clock, CheckCircle2, ArrowLeft, AlertCircle } from "lucide-react";
import { dashboardHref } from "@/lib/appUrl";

export const metadata = {
  title: "Terms & Conditions — Aetheron Protocol & Node",
  description:
    "Official Terms & Conditions for Aetheron Protocol, Epoch 1 Pioneer Boost program, Aether Points loyalty disclaimers, and Aetheron Node operation.",
  alternates: {
    canonical: "https://aetheronnode.com/terms",
  },
  openGraph: {
    title: "Terms & Conditions — Aetheron Protocol & Node",
    description:
      "Terms of participation for Epoch 1, Aether Points disclosures, 2.0x Pioneer Boost rules, and zero-proxy node usage.",
    url: "https://aetheronnode.com/terms",
    siteName: "Aetheron Protocol",
    images: [
      {
        url: "https://aetheronnode.com/og-image.png",
        width: 1200,
        height: 630,
        alt: "Aetheron Protocol Terms & Conditions",
      },
    ],
    type: "article",
  },
  twitter: {
    card: "summary_large_image",
    title: "Terms & Conditions — Aetheron Protocol",
    description: "Official Terms & Conditions, Epoch 1 disclaimers, and Aetheron Node guidelines.",
    images: ["https://aetheronnode.com/og-image.png"],
  },
};

export default function TermsAndConditionsPage() {
  return (
    <div className="min-h-screen bg-[#070b09] text-white flex flex-col justify-between selection:bg-[#26c764]/30 selection:text-[#26c764]">
      {/* Navigation Bar */}
      <header className="border-b border-white/[0.08] bg-[#0c120f]/80 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 font-bold tracking-tight text-white hover:opacity-80 transition-opacity">
            <img src="/logo.svg" alt="Aetheron Protocol" className="w-8 h-8 rounded-lg object-contain" />
            <span className="font-mono text-sm tracking-wide">AETHERON <span className="text-[#26c764]">PROTOCOL</span></span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              href="/privacy"
              className="text-xs font-medium px-3 py-2 rounded-xl text-[#849389] hover:text-white transition-colors"
            >
              Privacy Policy
            </Link>
            <Link
              href={dashboardHref()}
              className="text-xs font-medium px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-[#849389] hover:text-white border border-white/10 transition-colors flex items-center gap-1.5"
            >
              <ArrowLeft size={14} /> Back to Dashboard
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto px-6 py-12 space-y-10">
        <div>
          <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            Protocol Governance &amp; Disclosures
          </span>
          <h1 className="text-3xl font-extrabold tracking-tight mt-3 text-white">Terms &amp; Conditions</h1>
          <p className="text-sm text-[#849389] mt-2 font-mono">Effective Date: December 1, 2026 • Version 2.2.1</p>
        </div>

        {/* Highlight Box: Epoch 1 & Aether Points */}
        <div className="p-6 rounded-2xl bg-[#0e1612] border border-emerald-500/25 space-y-3">
          <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Clock size={16} className="text-[#26c764]" />
            Epoch 1 &amp; Genesis Program Disclosure
          </h2>
          <p className="text-sm text-[#c8d3cc] leading-relaxed">
            <strong>EPOCH 1:</strong> Aether Points are Epoch 1 testnet/loyalty points with no guaranteed cash value.
            The first 10,000 accounts earn a <strong>2.0x Pioneer Boost</strong> on uptime points until 31 December 2026.
          </p>
          <p className="text-xs text-[#849389] leading-relaxed">
            Participation in the Aetheron Protocol testnet is voluntary. Points serve solely as telemetry-contribution
            accounting metrics and do not constitute legal tender, securities, investment contracts, or an entitlement
            to future financial compensation.
          </p>
        </div>

        {/* Section 1 */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-white">1. Acceptance of Terms</h2>
          <p className="text-sm text-[#849389] leading-relaxed">
            By installing or running the Aetheron Node browser extension, accessing the Aetheron Web Dashboard at{" "}
            <span className="text-white">aetheronnode.com</span> or <span className="text-white">app.aetheronnode.com</span>,
            or registering an operator account, you agree to be bound by these Terms &amp; Conditions and our{" "}
            <Link href="/privacy" className="text-[#26c764] hover:underline">Privacy Policy</Link>.
          </p>
        </section>

        {/* Section 2 */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-white">2. Epoch 1, Aether Points &amp; 2.0x Pioneer Boost</h2>
          <ul className="space-y-2.5 text-sm text-[#849389]">
            <li className="flex items-start gap-2">
              <CheckCircle2 size={16} className="text-[#26c764] shrink-0 mt-0.5" />
              <span>
                <strong className="text-white">No Guaranteed Cash Value:</strong> Aether Points are Epoch 1 testnet/loyalty
                points with no guaranteed cash or token value. Points are non-transferable, have no monetary redemption
                right, and may be adjusted, audited, or reset across protocol phases.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 size={16} className="text-[#26c764] shrink-0 mt-0.5" />
              <span>
                <strong className="text-white">2.0x Pioneer Boost:</strong> The first 10,000 accounts earn 2x uptime points until 31 December 2026 (the end of Season 1, Epoch 1). Data-measured, referral and bonus points are not boosted. Nodes on
                datacenter or hosting IP addresses earn no points and receive no boost. Aetheron Protocol Foundation
                reserves the right to conclude or modify the boost at any epoch transition.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 size={16} className="text-[#26c764] shrink-0 mt-0.5" />
              <span>
                <strong className="text-white">Automatic Monthly UTC Epochs and Seasons:</strong> Epochs roll over automatically on
                the 1st of each calendar month at 00:00 UTC. Each season has 12 epochs: Season 1, Epoch 1 began on
                1 December 2026, and a new season begins every 1 December. November 2026 is the Genesis period before
                Season 1. Daily uptime streaks
                (up to 1.25x multiplier) and 1-click daily loyalty claims (+50 points after 30 minutes of verified daily
                uptime) reset on a 00:00 UTC schedule.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 size={16} className="text-[#26c764] shrink-0 mt-0.5" />
              <span>
                <strong className="text-white">Multi-Tier Referral Program:</strong> Operators earn non-dilutive referral
                commissions of 20% (Tier 1), 10% (Tier 2), and 5% (Tier 3) based on verified downstream node telemetry.
                Self-referrals or automated sybil farming void all accrued referral balances.
              </span>
            </li>
          </ul>
        </section>

        {/* Section 3 */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-white">3. Node Operation &amp; Zero-Proxy Warranty</h2>
          <p className="text-sm text-[#849389] leading-relaxed">
            The Aetheron Node browser extension exclusively measures connection uptime and outbound round-trip latency against
            a fixed allowlist of public endpoints. It never acts as an exit proxy, VPN node, or traffic relay, and it
            never inspects personal browsing data. Operators remain responsible for ensuring their use complies with their
            local ISP terms of service.
          </p>
        </section>

        {/* Section 4 */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-white">4. Prohibited Conduct &amp; Anti-Sybil Enforcement</h2>
          <div className="p-4 rounded-xl bg-[#0c120f] border border-white/5 space-y-2 text-xs text-[#849389]">
            <p className="flex items-center gap-2 text-white font-semibold">
              <AlertCircle size={15} className="text-amber-400" />
              Operators may not:
            </p>
            <ul className="space-y-1.5 pl-6 list-disc">
              <li>Spoof telemetry heartbeats, replay API payloads, or alter client-side timing counters.</li>
              <li>Operate fleets over cloud datacenters, VPN exit nodes, or headless server farms to farm residential points.</li>
              <li>Exceed the permitted device cap (maximum 3 verified nodes per operator account) or create duplicate sybil accounts.</li>
              <li>Attempt to probe, overload, or reverse-engineer protocol RPC guards or authentication endpoints.</li>
            </ul>
          </div>
          <p className="text-xs text-[#849389] leading-relaxed">
            Accounts flagged by automated quality checks (network quality below 75% or non-residential IP classification)
            have point accrual automatically suppressed or forfeited without notice.
          </p>
        </section>

        {/* Section 5 */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-white">5. Limitation of Liability &amp; Protocol Changes</h2>
          <p className="text-sm text-[#849389] leading-relaxed">
            The Aetheron Protocol, extension, and web dashboard are provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo;
            during testnet development without warranties of uninterrupted availability. To the fullest extent permitted by
            law, Aetheron Protocol Foundation shall not be liable for indirect, incidental, or consequential damages arising
            from node participation or epoch scoring changes.
          </p>
        </section>

        {/* Section 6 */}
        <section className="space-y-3 pt-4 border-t border-white/[0.08]">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Scale size={18} className="text-[#26c764]" />
            6. Contact &amp; Legal Inquiries
          </h2>
          <p className="text-sm text-[#849389]">
            Questions regarding these Terms &amp; Conditions or Epoch 1 governance may be directed to:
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
            <Link href="/privacy" className="hover:text-white transition-colors">Privacy Policy</Link>
            <Link href="/terms" className="hover:text-white transition-colors underline">Terms &amp; Conditions</Link>
            <a href="https://x.com/aetheronnode" target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">X (@aetheronnode)</a>
            <Link href={dashboardHref()} className="hover:text-white transition-colors">Web Portal</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
