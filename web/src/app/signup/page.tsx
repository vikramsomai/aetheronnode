"use client";

import { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Network, Mail, Lock, ArrowRight, Loader2, User, Gift, CheckCircle2 } from "lucide-react";
import { signUpWithEmail, signInWithGoogle, supabase } from "@/lib/supabase";
import { authedFetch } from "@/lib/clientFetch";
import { goToDashboard } from "@/lib/appUrl";

function SignupContent() {
  const searchParams = useSearchParams();
  const refParam = searchParams.get("ref");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [referralCode, setReferralCode] = useState(refParam || "AETH-VIP99");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (refParam) {
      setReferralCode(refParam);
    }
  }, [refParam]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        goToDashboard();
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        goToDashboard();
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleEmailSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const authData = await signUpWithEmail(email, password, {
        username,
        referralCode,
      });

      const newUserId = authData?.user?.id || `usr-${Date.now()}`;

      // Register referral code link in protocol (identity comes from the session token)
      await authedFetch("/api/referrals", {
        method: "POST",
        body: JSON.stringify({
          action: "link_signup",
          code: referralCode,
        }),
      }).catch(() => {});

      // If email confirmation is required there is no active session yet; send the
      // user to login instead of a dashboard that would immediately bounce back.
      const { data } = await supabase.auth.getSession();
      if (data.session?.user) {
        goToDashboard();
      } else {
        setError("Account created. Check your email to confirm, then sign in.");
        setLoading(false);
      }
    } catch (err: any) {
      setError(err.message || "Failed to create account in Supabase.");
      setLoading(false);
    }
  };

  const handleGoogleSignup = async () => {
    setError("");
    setLoading(true);
    try {
      if (referralCode) {
        localStorage.setItem("aetheron_pending_ref_code", referralCode);
      }
      await signInWithGoogle();
    } catch (err: any) {
      setError(err.message || "Failed to sign up with Google.");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#090c0a] flex flex-col items-center justify-center relative overflow-hidden py-12 px-4">
      <div className="w-full max-w-md p-8 rounded-2xl bg-[#111613] border border-white/[0.08] relative z-10">
        <div className="flex flex-col items-center mb-6">
          <img 
            src="/logo.svg" 
            alt="Aetheron Protocol" 
            className="w-12 h-12 rounded-xl object-contain mb-4"
          />
          <h1 className="text-xl font-bold tracking-tight text-white">Join Aetheron Network</h1>
          <p className="text-[#849389] text-xs text-center mt-1">
            Connect your node, benchmark residential uptime, and earn Epoch 1 pioneer rewards.
          </p>
        </div>

        {/* Aetheron Referral Bonus Callout */}
        <div className="mb-6 p-3.5 rounded-xl bg-black/40 border border-white/[0.08] flex items-center gap-3">
          <Gift className="text-[#26c764] flex-shrink-0" size={18} />
          <div className="text-xs text-[#849389]">
            <span className="font-semibold text-white">+1,000 Points welcome boost</span> for you and your referrer after 24 hours of verified uptime.
          </div>
        </div>

        {error && (
          <div className="mb-6 p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-sm text-center">
            {error}
          </div>
        )}

        <form onSubmit={handleEmailSignup} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="signup-username" className="text-sm font-medium text-foreground/80">Operator Username</label>
            <div className="relative">
              <User className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={18} />
              <input 
                id="signup-username"
                type="text" 
                required
                aria-label="Operator Username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full bg-black/40 border border-white/10 rounded-xl py-3 pl-10 pr-4 text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all text-white"
                placeholder="aeth_node_operator"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label htmlFor="signup-email" className="text-sm font-medium text-foreground/80">Email Address</label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={18} />
              <input 
                id="signup-email"
                type="email" 
                required
                aria-label="Email Address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-black/40 border border-white/10 rounded-xl py-3 pl-10 pr-4 text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all text-white"
                placeholder="name@example.com"
              />
            </div>
          </div>
          
          <div className="space-y-2">
            <label htmlFor="signup-password" className="text-sm font-medium text-foreground/80">Password</label>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={18} />
              <input 
                id="signup-password"
                type="password" 
                required
                minLength={6}
                aria-label="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-black/40 border border-white/10 rounded-xl py-3 pl-10 pr-4 text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all text-white"
                placeholder="••••••••"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between items-center">
              <label htmlFor="signup-refcode" className="text-sm font-medium text-foreground/80">Referral Code</label>
              <span className="text-xs text-primary flex items-center gap-1 font-medium">
                <CheckCircle2 size={12} /> Tier 1 Linked
              </span>
            </div>
            <div className="relative">
              <Gift className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={18} />
              <input 
                type="text" 
                value={referralCode}
                onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                className="w-full bg-black/40 border border-primary/30 rounded-xl py-3 pl-10 pr-4 text-sm font-mono focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all text-primary uppercase"
                placeholder="AETH-VIP99"
              />
            </div>
          </div>

          <button 
            type="submit" 
            disabled={loading}
            className="w-full bg-primary hover:bg-primary/90 text-black font-semibold rounded-xl py-3 mt-6 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {loading ? <Loader2 className="animate-spin" size={18} /> : "Launch Aetheron Node"}
            {!loading && <ArrowRight size={18} />}
          </button>
        </form>

        <div className="mt-6 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <span className="h-px w-full bg-white/10"></span>
          <span>OR</span>
          <span className="h-px w-full bg-white/10"></span>
        </div>

        <button 
          onClick={handleGoogleSignup}
          type="button"
          disabled={loading}
          className="w-full mt-6 bg-white border border-white/10 hover:bg-white/90 text-black font-semibold rounded-xl py-3 transition-all flex items-center justify-center gap-3 disabled:opacity-50"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" xmlns="http://www.w3.org/2000/svg"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
          Continue with Google
        </button>

        <p className="mt-8 text-center text-xs text-[#849389]">
          Already registered?{" "}
          <Link href="/login" className="text-[#26c764] hover:underline font-semibold">
            Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background flex items-center justify-center"><Loader2 className="animate-spin text-primary" size={36} /></div>}>
      <SignupContent />
    </Suspense>
  );
}
