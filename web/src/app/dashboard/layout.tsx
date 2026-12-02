"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LayoutDashboard, Settings, Gift, Clock, LogOut, Loader2, User, Wallet } from "lucide-react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { signOut, supabase, getPermanentWallet, saveWalletPermanently } from "@/lib/supabase";
import type { User as SupabaseUser, Session } from "@supabase/supabase-js";
import { WalletConnectModal } from "@/components/WalletConnectModal";
import { getEpochInfo, formatEpochCountdown } from "@/lib/epoch";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Live countdown to the next Epoch boundary (first day of next month, UTC)
function EpochCountdown() {
  const [label, setLabel] = useState<string>("Calculating...");
  const [epochInfo, setEpochInfo] = useState(() => getEpochInfo());
  const [isPioneerActive, setIsPioneerActive] = useState(false);

  useEffect(() => {
    const tick = () => {
      const now = Date.now();
      const info = getEpochInfo();
      setEpochInfo(info);
      setLabel(formatEpochCountdown(info.secondsRemainingInEpoch));
      setIsPioneerActive(now < Date.UTC(2027, 0, 1));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="border-b border-white/[0.06] bg-gradient-to-r from-[#26c764]/[0.08] to-transparent px-6 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 z-10">
      <span className="text-[11px] text-[#83948a] flex items-center gap-2">
        <Clock size={12} className="text-[#26c764]" />
        {epochInfo.isGenesis ? (
          <>Season 1 starts in </>
        ) : (
          <>
            <span className="text-[#f2f7f4]">{epochInfo.seasonLabel}</span> · {epochInfo.seasonProgressLabel} ·{" "}
            {epochInfo.nextSeasonNumber !== epochInfo.seasonNumber
              ? `Season ${epochInfo.nextSeasonNumber} starts in `
              : `Epoch ${epochInfo.nextEpochNumber} begins in `}
          </>
        )}
        <span className="font-mono text-[#f2f7f4] tabular-nums">{label}</span>
      </span>
      {isPioneerActive && (
        <span className="text-[11px] font-medium text-[#26c764]">Pioneer Boost: 2x uptime for the first 10,000 accounts until 31 Dec</span>
      )}
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [wallet, setWallet] = useState<{ address: string; chain: string; name: string } | null>(null);
  const [walletModalOpen, setWalletModalOpen] = useState(false);

  useEffect(() => {
    let isMounted = true;
    // `authResolved` flips true only once Supabase emits INITIAL_SESSION (or
    // SIGNED_OUT). Until then we MUST NOT redirect to /login: immediately after
    // the OAuth callback the session cookie is still hydrating and getSession()
    // can transiently return null, which would bounce the user back to /login
    // and create a redirect loop.
    let authResolved = false;

    const applySession = (session: Session | null) => {
      if (!isMounted) return;
      if (session?.user) {
        setUser(session.user);
        setLoading(false);
        getPermanentWallet(session.user.id).then((w) => {
          if (isMounted && w) setWallet(w);
        });
      } else if (authResolved) {
        // Confirmed signed-out (post INITIAL_SESSION / SIGNED_OUT): safe to leave.
        setUser(null);
        setLoading(false);
        router.push("/login");
      }
      // else: keep the spinner while the initial session is still resolving.
    };

    // getSession() is only a hint used to paint the dashboard faster; the
    // authoritative redirect decision is deferred to INITIAL_SESSION below.
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!isMounted) return;
      if (session?.user) {
        setUser(session.user);
        setLoading(false);
        getPermanentWallet(session.user.id).then((w) => {
          if (isMounted && w) setWallet(w);
        });
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted) return;
      if (event === "INITIAL_SESSION" || event === "SIGNED_OUT") {
        authResolved = true;
      }
      applySession(session);
    });

    getPermanentWallet().then((w) => {
      if (isMounted && w) setWallet(w);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [router]);

  const handleLogout = async () => {
    await signOut();
    router.push("/login");
  };

  const navLinks = [
    { href: "/dashboard", label: "Node Overview", icon: LayoutDashboard },
    { href: "/dashboard/rewards", label: "Rewards & Referrals", icon: Gift },
    { href: "/dashboard/history", label: "Epoch History", icon: Clock },
    { href: "/dashboard/profile", label: "Profile & Wallet", icon: User },
    { href: "/dashboard/settings", label: "Settings", icon: Settings },
  ];

  if (loading || !user) {
    return (
      <div className="flex h-screen w-full flex-col items-center justify-center bg-[#0a0c0a] gap-4">
        <Loader2 className="animate-spin text-primary" size={48} />
        <span className="text-xs font-mono uppercase tracking-widest text-muted-foreground">
          Authenticating Session...
        </span>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-[#0a0c0a] overflow-hidden">
      {/* Wallet Connect Modal */}
      <WalletConnectModal 
        isOpen={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
        userId={user?.id}
        onWalletConnected={(addr, chain) => {
          const w = { address: addr, chain, name: "Wallet" };
          setWallet(w);
          if (user?.id) {
            saveWalletPermanently(user.id, w);
          }
          setWalletModalOpen(false);
        }}
        onWalletDisconnected={() => {
          setWallet(null);
        }}
      />

      {/* Sidebar */}
      <aside className="w-64 border-r border-white/[0.08] bg-[#0e1310] flex flex-col hidden md:flex relative z-20">
        <div className="p-6 pb-5">
          <Link href="/" className="flex items-center gap-3">
            <img 
              src="/logo.svg" 
              alt="Aetheron Protocol" 
              className="w-8 h-8 rounded-lg object-contain"
            />
            <div>
              <span className="text-base font-semibold tracking-tight text-white block leading-tight">Aetheron</span>
              <span className="text-[11px] text-[#83948a] block font-medium">Protocol</span>
            </div>
          </Link>
        </div>

        <nav className="flex-1 px-3 py-2 space-y-1">
          {navLinks.map((link) => {
            const Icon = link.icon;
            const isActive = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  "flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors",
                  isActive
                    ? "text-[#f2f7f4] bg-white/[0.07]"
                    : "text-[#83948a] hover:bg-white/[0.04] hover:text-[#f2f7f4]"
                )}
              >
                <Icon size={16} className={cn(isActive ? "text-[#26c764]" : "text-[#83948a]")} />
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/[0.08]">
          <Link href="/dashboard/profile" className="flex items-center gap-3 px-3 py-2.5 mb-1.5 rounded-lg border border-white/[0.06] hover:bg-white/[0.04] transition-colors">
            <div className="w-8 h-8 rounded-full bg-white/[0.08] flex items-center justify-center text-xs font-medium text-[#f2f7f4]">
              {user?.email?.charAt(0).toUpperCase() || "O"}
            </div>
            <div className="flex flex-col overflow-hidden text-xs">
              <span className="font-medium text-[#f2f7f4] truncate" title={user?.email || "Aetheron Node"}>
                {user?.email?.split("@")[0] || "Operator"}
              </span>
              <span className="text-[11px] text-[#83948a] flex items-center gap-1.5 mt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#26c764]" /> Synced
              </span>
            </div>
          </Link>
          <button 
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[#83948a] hover:bg-red-500/10 hover:text-red-400 transition-colors"
          >
            <LogOut size={14} />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col relative overflow-hidden bg-[#0b0f0d] min-w-0">
        <header className="h-14 border-b border-white/[0.08] flex items-center justify-between px-6 bg-[#0e1310] z-10 sticky top-0">
          <div className="flex items-center gap-3">
            <Link href="/" className="md:hidden shrink-0">
              <img src="/logo.svg" alt="Aetheron Protocol" className="w-7 h-7 rounded-lg object-contain" />
            </Link>
            <h1 className="text-sm font-medium text-[#f2f7f4]">
              Dashboard
            </h1>
            <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-white/[0.06] text-[#83948a] border border-white/[0.06]">
              {getEpochInfo().epochLabel}
            </span>
          </div>
          <div className="flex items-center gap-3">
            {/* Wallet Connect Trigger */}
            <button
              onClick={() => setWalletModalOpen(true)}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors border ${
                wallet 
                  ? "bg-white/[0.06] text-[#26c764] border-white/[0.1] hover:bg-white/[0.09]" 
                  : "bg-white/[0.04] text-[#83948a] border-white/[0.08] hover:text-[#f2f7f4] hover:bg-white/[0.07]"
              }`}
            >
              <Wallet size={13} className={wallet ? "text-[#26c764]" : "text-[#83948a]"} />
              {wallet ? `${wallet.address.slice(0, 4)}...${wallet.address.slice(-4)}` : "Connect Wallet"}
            </button>

            <div className="hidden sm:flex items-center gap-2 bg-white/[0.04] border border-white/[0.06] px-3 py-1.5 rounded-lg">
              <span className="w-1.5 h-1.5 rounded-full bg-[#26c764]" />
              <span className="text-xs text-[#83948a]">Residential Pool Active</span>
            </div>
          </div>
        </header>

        <EpochCountdown />

        <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 md:p-8 z-10 scroll-smooth min-w-0">
          {children}
        </div>

        {/* Compliance & transparency disclosure (always visible) */}
        <footer className="border-t border-white/[0.06] bg-[#0e1310] px-6 py-2.5 text-[11px] leading-relaxed text-[#83948a] flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 z-10">
          <span>
            Node measures uptime &amp; public-endpoint latency only — no proxy or traffic routing.
            Aether Points are testnet/loyalty points with no guaranteed cash value.
          </span>
          <div className="flex items-center gap-4 shrink-0">
            <a
              href="https://x.com/aetheronnode"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#83948a] hover:text-[#f2f7f4] transition-colors"
            >
              X (@aetheronnode)
            </a>
            <Link href="/privacy" className="text-[#26c764] hover:underline">
              Privacy Policy
            </Link>
            <Link href="/terms" className="text-[#26c764] hover:underline">
              Terms &amp; Conditions
            </Link>
          </div>
        </footer>
      </main>
    </div>
  );
}
