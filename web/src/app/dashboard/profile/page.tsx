"use client";

import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { 
  User, 
  Wallet, 
  ShieldCheck, 
  Award, 
  Copy, 
  CheckCircle2, 
  ExternalLink, 
  Sparkles, 
  Activity, 
  HardDrive, 
  Clock,
  Layers,
  Key
} from "lucide-react";
import { 
  supabase, 
  getPermanentWallet, 
  saveWalletPermanently, 
  disconnectWalletPermanently 
} from "@/lib/supabase";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { WalletConnectModal } from "@/components/WalletConnectModal";
import { authedFetch } from "@/lib/clientFetch";

export default function ProfilePage() {
  const [user, setUser] = useState<SupabaseUser | null>(null);
  const [session, setSession] = useState<any>(null);
  const [wallet, setWallet] = useState<{ address: string; chain: string; name: string } | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [nodeData, setNodeData] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);

  useEffect(() => {
    let isMounted = true;

    const fetchProfileNode = (u: SupabaseUser | null) => {
      if (!u) return;
      authedFetch(`/api/node/status`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (isMounted && data) setNodeData(data);
        })
        .catch(() => {});
      authedFetch(`/api/profile`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (isMounted && data?.profile) setProfile(data.profile);
        })
        .catch(() => {});
    };

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!isMounted) return;
      const u = session?.user || null;
      setUser(u);
      setSession(session);
      fetchProfileNode(u);
      if (u) {
        getPermanentWallet(u.id).then((w) => {
          if (isMounted && w) setWallet(w);
        });
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!isMounted) return;
      const u = session?.user || null;
      setUser((prev) => {
        if (prev?.id !== u?.id) {
          fetchProfileNode(u);
          if (u) {
            getPermanentWallet(u.id).then((w) => {
              if (isMounted && w) setWallet(w);
            });
          }
          return u;
        }
        return prev;
      });
      setSession(session);
    });

    supabase.auth.getSession().then(({ data: { session } }) => {
      getPermanentWallet(session?.user?.id).then((w) => {
        if (isMounted && w) setWallet(w);
      });
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const referralCode =
    profile?.referral_code ||
    (user ? `AETH-${user.id.replace(/-/g, "").slice(0, 12).toUpperCase()}` : "AETH-VIP99");

  const copyRefCode = () => {
    navigator.clipboard.writeText(referralCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  // One-time link code for the extension popup ("Paste a link code"). It holds
  // no tokens: the extension redeems it once and gets its own session.
  const [linkCode, setLinkCode] = useState<string | null>(null);
  const [linkCodeError, setLinkCodeError] = useState<string | null>(null);
  const createLinkCode = async () => {
    setLinkCodeError(null);
    const { data, error } = await supabase.rpc("create_extension_link_code");
    if (error || typeof data !== "string") {
      setLinkCodeError("Could not create a code. Try again.");
      return;
    }
    setLinkCode(data);
    navigator.clipboard.writeText(data).catch(() => {});
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2500);
  };

  const pushSyncToExtension = () => {
    if (!user) return;
    const payload = {
      userId: user.id,
      userEmail: user.email,
      referralCode,
      token: session?.access_token || "",
      // The refresh token lets the extension renew the 1-hour access token, so the
      // node keeps running instead of stopping after an hour.
      refreshToken: session?.refresh_token || "",
      expiresAt: session?.expires_at || 0,
    };

    localStorage.setItem("aetheron_auth_user", JSON.stringify(payload));
    window.postMessage({ type: "AETHERON_MANUAL_PUSH_SYNC", payload }, "*");
    setSyncStatus("Broadcasted to Extension! Open the popup to see it active.");
    setTimeout(() => setSyncStatus(null), 4000);
  };

  const totalPoints = profile?.total_points ?? nodeData?.totalPoints ?? 0;
  const rank = profile?.rank_name ?? nodeData?.rank?.name ?? "Iron";

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Wallet Connection Modal */}
      <WalletConnectModal 
        isOpen={modalOpen} 
        onClose={() => setModalOpen(false)}
        userId={user?.id}
        onWalletConnected={(addr, chain) => {
          const w = { address: addr, chain, name: "Connected Wallet" };
          setWallet(w);
          if (user?.id) saveWalletPermanently(user.id, w);
          setModalOpen(false);
        }}
        onWalletDisconnected={() => {
          setWallet(null);
        }}
      />

      {/* Profile Header Card */}
      <div className="p-7 rounded-2xl bg-[#111613] border border-white/[0.08] flex flex-col md:flex-row items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center font-bold text-xl text-[#26c764] font-mono">
            {user?.email?.charAt(0).toUpperCase() || "A"}
          </div>
          <div className="space-y-1 text-center md:text-left">
            <div className="flex items-center gap-2.5 justify-center md:justify-start">
              <h2 className="text-xl font-bold text-white">
                {user?.email?.split("@")[0] || "Operator"}
              </h2>
              <span className="text-[11px] px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[#26c764] font-bold font-mono">
                {rank} Tier
              </span>
            </div>
            <p className="text-xs text-[#849389]">{user?.email || "node@aetheronnode.com"}</p>
            <div className="flex items-center gap-2 pt-0.5 text-xs text-[#849389]">
              <span className="text-[#26c764] flex items-center gap-1 font-medium">
                <CheckCircle2 size={13} /> Active Node Operator
              </span>
              <span>•</span>
              <span>Epoch 1 Genesis</span>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-3 w-full md:w-auto">
          <button
            onClick={() => setModalOpen(true)}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#26c764] text-[#041007] font-bold text-xs hover:bg-[#2fe072] transition-colors flex items-center justify-center gap-2 active:scale-[0.98]"
          >
            <Wallet size={14} />
            {wallet ? `${wallet.address.slice(0, 6)}...${wallet.address.slice(-4)}` : "Connect Web3 Wallet"}
          </button>
        </div>
      </div>

      {/* Chrome Extension & Google Login Pairing Card */}
      <div className="p-6 rounded-2xl bg-[#111613] border border-white/[0.08] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#26c764]/10 border border-[#26c764]/20 flex items-center justify-center text-[#26c764]">
              <HardDrive size={18} />
            </div>
            <div>
              <h3 className="font-bold text-sm text-white">Browser Node Extension (Google &amp; Web Sync)</h3>
              <p className="text-xs text-[#849389]">
                Logged in with Google? Pair your Chrome Extension instantly without entering a password.
              </p>
            </div>
          </div>
          <span className="text-[11px] px-2.5 py-0.5 rounded-full font-bold border bg-primary/10 text-primary border-primary/30 w-fit">
            Extension Ready
          </span>
        </div>

        {syncStatus && (
          <div className="p-3 rounded-xl bg-primary/15 border border-primary/30 text-primary text-xs font-semibold">
            {syncStatus}
          </div>
        )}

        <div className="p-4 rounded-xl bg-black/40 border border-white/5 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-white">Method 1: Direct 1-Click Sync</div>
            <p className="text-xs text-[#849389]">
              Click to push this authenticated Google session directly to your Chrome Extension.
            </p>
          </div>
          <button
            onClick={pushSyncToExtension}
            className="px-4 py-2.5 rounded-xl bg-[#26c764] hover:bg-[#2fe072] text-[#041007] text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-[0_0_15px_rgba(38,199,100,0.3)] active:scale-95"
          >
            <Activity size={14} />
            <span>⚡ Push Session to Extension</span>
          </button>
        </div>

        <div className="p-4 rounded-xl bg-black/40 border border-white/5 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-semibold text-white">Method 2: Link code</div>
            <p className="text-xs text-[#849389]">
              Create a one-time code and paste it into the extension popup under &quot;Paste a link code&quot;. It
              works once and expires after 10 minutes.
            </p>
            {linkCode && (
              <p className="pt-1 font-mono text-sm tracking-wide text-[#f2f7f4] select-all">{linkCode}</p>
            )}
            {linkCodeError && <p className="pt-1 text-xs text-red-400">{linkCodeError}</p>}
          </div>
          <button
            onClick={createLinkCode}
            className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-2 active:scale-95"
          >
            {copiedKey ? <CheckCircle2 size={14} className="text-[#26c764]" /> : <Copy size={14} />}
            <span>{copiedKey ? "Code copied" : linkCode ? "New code" : "Create link code"}</span>
          </button>
        </div>
      </div>

      {/* Web3 Airdrop Payout Card */}
      <div className="p-5 rounded-xl bg-[#121814] border border-white/[0.08] space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-[#26c764]">
              <Wallet size={18} />
            </div>
            <div>
              <h3 className="font-medium text-sm text-[#f2f7f4]">Epoch 1 Payout Destination</h3>
              <p className="text-xs text-[#83948a]">Permanently stored in cloud for token reward distribution</p>
            </div>
          </div>
          <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-medium border ${
            wallet 
              ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" 
              : "bg-amber-500/10 text-amber-400 border-amber-500/20"
          }`}>
            {wallet ? "Permanently Saved" : "No Wallet Connected"}
          </span>
        </div>

        <div className="p-4 rounded-lg bg-[#0e1310] border border-white/[0.06] flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="space-y-1 text-center sm:text-left">
            <div className="text-[11px] text-[#83948a] flex items-center justify-center sm:justify-start gap-1.5">
              <span>Primary Payout Address</span>
              {wallet && (
                <span className="text-[10px] px-1.5 py-0.2 rounded bg-white/[0.06] text-[#26c764] border border-white/[0.06]">
                  Cloud Synced
                </span>
              )}
            </div>
            <div className="text-xs font-mono font-medium text-[#f2f7f4] break-all">
              {wallet ? wallet.address : "No wallet connected yet"}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {wallet && (
              <button
                onClick={async () => {
                  setWallet(null);
                  await disconnectWalletPermanently(user?.id);
                }}
                className="px-3 py-1.5 rounded-lg border border-red-500/20 text-red-400 hover:bg-red-500/10 text-xs font-medium transition-colors"
              >
                Disconnect
              </button>
            )}
            <button
              onClick={() => setModalOpen(true)}
              className="px-3.5 py-1.5 rounded-lg bg-[#26c764] hover:bg-[#2fe072] text-[#041007] text-xs font-semibold transition-colors"
            >
              {wallet ? "Change Wallet" : "Connect Wallet"}
            </button>
          </div>
        </div>
      </div>

      {/* Operator Statistics Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="p-6 rounded-2xl bg-card/40 border border-white/5 backdrop-blur-xl space-y-2">
          <span className="text-xs text-muted-foreground uppercase tracking-wider font-semibold">Total Aether Points</span>
          <div className="text-3xl font-extrabold font-mono text-primary">{totalPoints.toLocaleString()}</div>
          <p className="text-xs text-muted-foreground">Lifetime across node &amp; referral tiers</p>
        </div>

        <div className="p-6 rounded-2xl bg-card/40 border border-white/5 backdrop-blur-xl space-y-2">
          <span className="text-xs text-muted-foreground uppercase tracking-wider font-semibold">Personal Referral Code</span>
          <div className="flex items-center justify-between">
            <span className="text-xl font-bold font-mono text-foreground">{referralCode}</span>
            <button
              onClick={copyRefCode}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 transition-colors text-xs text-primary"
            >
              {copiedCode ? <CheckCircle2 size={16} /> : <Copy size={16} />}
            </button>
          </div>
          <p className="text-xs text-muted-foreground">3-Tier family tree active (20%/10%/5%)</p>
        </div>

        <div className="p-6 rounded-2xl bg-card/40 border border-white/5 backdrop-blur-xl space-y-2">
          <span className="text-xs text-muted-foreground uppercase tracking-wider font-semibold">Current Network Rank</span>
          <div className="text-3xl font-extrabold font-mono text-foreground">{rank}</div>
          <p className="text-xs text-muted-foreground">Progressing toward the next tier</p>
        </div>
      </div>

      {/* Account Verification & Security */}
      <div className="p-6 rounded-2xl bg-card/40 border border-white/5 backdrop-blur-xl space-y-4">
        <h3 className="font-semibold text-base">Verification &amp; Security</h3>
        <div className="divide-y divide-white/5 text-sm">
          <div className="py-3 flex items-center justify-between">
            <div>
              <div className="font-medium text-foreground">Email Authentication</div>
              <div className="text-xs text-muted-foreground">Verified node operator identity</div>
            </div>
            <span className="text-xs font-semibold text-emerald-400 flex items-center gap-1">
              <CheckCircle2 size={14} /> Verified
            </span>
          </div>

          <div className="py-3 flex items-center justify-between">
            <div>
              <div className="font-medium text-foreground">Solana Wallet Signature</div>
              <div className="text-xs text-muted-foreground">Proves non-custodial ownership of token recipient address</div>
            </div>
            <span className={`text-xs font-semibold flex items-center gap-1 ${wallet ? "text-emerald-400" : "text-muted-foreground"}`}>
              {wallet ? <CheckCircle2 size={14} /> : null}
              {wallet ? "Signature Active" : "Pending Link"}
            </span>
          </div>

          <div className="py-3 flex items-center justify-between">
            <div>
              <div className="font-medium text-foreground">Residential IP Clearance</div>
              <div className="text-xs text-muted-foreground">Clean network quality score without datacenter/VPN blocking</div>
            </div>
            <span className="text-xs font-semibold text-emerald-400 flex items-center gap-1">
              <CheckCircle2 size={14} /> {nodeData?.node?.networkQuality ?? 0}% Quality
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
