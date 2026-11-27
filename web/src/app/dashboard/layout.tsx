"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Network, LayoutDashboard, Settings, Gift, Clock, LogOut, Loader2, User, Wallet } from "lucide-react";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { signOut, supabase } from "@/lib/supabase";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { WalletConnectModal } from "@/components/WalletConnectModal";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [wallet, setWallet] = useState<{ address: string; chain: string; name: string } | null>(null);
  const [walletModalOpen, setWalletModalOpen] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session?.user) {
        setUser(null);
        router.push("/login");
      } else {
        setUser(session.user);
      }
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session?.user) {
        setUser(null);
        router.push("/login");
      } else {
        setUser(session.user);
      }
      setLoading(false);
    });

    const saved = localStorage.getItem("aetheron_connected_wallet") || localStorage.getItem("grass_connected_wallet");
    if (saved) {
      try {
        setWallet(JSON.parse(saved));
      } catch (e) {}
    }

    return () => subscription.unsubscribe();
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
        onWalletConnected={(addr, chain) => {
          setWallet({ address: addr, chain, name: "Wallet" });
          setWalletModalOpen(false);
        }}
      />

      {/* Sidebar */}
      <aside className="w-64 border-r border-white/10 bg-black/40 flex flex-col hidden md:flex backdrop-blur-xl relative z-20">
        <div className="p-6">
          <Link href="/" className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-primary to-emerald-400 flex items-center justify-center text-black shadow-[0_0_20px_-3px_rgba(46,160,67,0.5)]">
              <Network size={22} />
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight">Aetheron</span>
              <span className="text-xs text-primary block font-medium">Protocol</span>
            </div>
          </Link>
        </div>

        <nav className="flex-1 px-4 py-4 space-y-1.5">
          {navLinks.map((link) => {
            const Icon = link.icon;
            const isActive = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  "flex items-center gap-3 px-4 py-3 rounded-xl font-medium transition-all duration-300 relative overflow-hidden group",
                  isActive
                    ? "text-primary bg-primary/10"
                    : "text-muted-foreground hover:bg-white/5 hover:text-foreground"
                )}
              >
                {isActive && (
                  <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-8 bg-primary rounded-r-full" />
                )}
                <Icon size={18} className={cn(isActive ? "text-primary" : "group-hover:text-foreground transition-colors")} />
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 bg-black/20">
          <Link href="/dashboard/profile" className="flex items-center gap-3 px-4 py-3 mb-2 bg-white/5 rounded-xl border border-white/10 hover:border-primary/30 transition-colors">
            <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-primary to-emerald-300 p-[2px] shadow-[0_0_10px_rgba(46,160,67,0.2)]">
              <div className="w-full h-full bg-black rounded-full flex items-center justify-center">
                <span className="text-xs font-bold text-primary font-mono">
                  {user?.email?.charAt(0).toUpperCase() || "G"}
                </span>
              </div>
            </div>
            <div className="flex flex-col overflow-hidden">
              <span className="text-sm font-semibold truncate" title={user?.email || "Aetheron Node"}>
                {user?.email?.split("@")[0] || "Operator"}
              </span>
              <span className="text-xs text-primary flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" /> Synced Node
              </span>
            </div>
          </Link>
          <button 
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded-xl font-medium text-xs text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors group"
          >
            <LogOut size={16} className="group-hover:text-destructive transition-colors" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col relative overflow-hidden bg-[#090c0a]">
        <header className="h-16 border-b border-white/[0.08] flex items-center justify-between px-8 bg-[#111613] z-10 sticky top-0">
          <div className="flex items-center gap-3">
            <h1 className="text-base font-semibold text-foreground">
              Aetheron Protocol Dashboard
            </h1>
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20">
              Epoch 1
            </span>
          </div>
          <div className="flex items-center gap-3">
            {/* Wallet Connect Trigger */}
            <button
              onClick={() => setWalletModalOpen(true)}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all border active:scale-95 ${
                wallet 
                  ? "bg-primary/10 text-primary border-primary/30 hover:bg-primary/20" 
                  : "bg-white/5 text-muted-foreground border-white/10 hover:border-primary/30 hover:text-foreground"
              }`}
            >
              <Wallet size={14} className={wallet ? "text-primary" : "text-muted-foreground"} />
              {wallet ? `${wallet.address.slice(0, 4)}...${wallet.address.slice(-4)}` : "Connect Wallet"}
            </button>

            <div className="hidden sm:flex items-center gap-2 bg-white/5 border border-white/10 px-3.5 py-1.5 rounded-full">
              <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
              <span className="text-xs font-medium text-foreground/80">Residential Pool: Active</span>
            </div>
          </div>
        </header>
        
        <div className="flex-1 overflow-auto p-4 md:p-8 z-10 scroll-smooth">
          {children}
        </div>
      </main>
    </div>
  );
}
