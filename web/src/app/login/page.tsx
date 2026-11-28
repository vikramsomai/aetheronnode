"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Network, Mail, Lock, ArrowRight, Loader2 } from "lucide-react";
import { signInWithEmail, signInWithGoogle, supabase } from "@/lib/supabase";
import { goToDashboard } from "@/lib/appUrl";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // Surface OAuth callback errors (e.g. "state is bad") passed via ?error=.
    const params = new URLSearchParams(window.location.search);
    const oauthError = params.get("error_description") || params.get("error");
    if (oauthError) setError(oauthError);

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

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      await signInWithEmail(email, password);
      // Confirm the session cookie is actually established before a full-page
      // handoff, otherwise the dashboard would bounce us back here.
      const { data } = await supabase.auth.getSession();
      if (data.session?.user) {
        goToDashboard();
      } else {
        setError("Signed in but the session could not be established. Please try again.");
        setLoading(false);
      }
    } catch (err: any) {
      setError(err.message || "Invalid credentials or account not found.");
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError("");
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      setError(err.message || "Failed to sign in with Google.");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#090c0a] flex flex-col items-center justify-center relative overflow-hidden p-4">
      <div className="w-full max-w-md p-8 rounded-2xl bg-[#111613] border border-white/[0.08] relative z-10">
        <div className="flex flex-col items-center mb-8">
          <img 
            src="/logo.svg" 
            alt="Aetheron Protocol" 
            className="w-12 h-12 rounded-xl object-contain mb-4"
          />
          <h1 className="text-xl font-bold tracking-tight text-white">Aetheron Protocol</h1>
          <p className="text-[#849389] text-xs text-center mt-1">
            Sign in to access your node telemetry, Epoch 1 rewards, and fleet dashboard.
          </p>
        </div>

        {error && (
          <div className="mb-6 p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-sm text-center">
            {error}
          </div>
        )}

        <form onSubmit={handleEmailLogin} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="login-email" className="text-sm font-medium text-foreground/80">Email Address</label>
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={18} />
              <input 
                id="login-email"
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
            <div className="flex justify-between items-center">
              <label htmlFor="login-password" className="text-sm font-medium text-foreground/80">Password</label>
            </div>
            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={18} />
              <input 
                id="login-password"
                type="password" 
                required
                aria-label="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-black/40 border border-white/10 rounded-xl py-3 pl-10 pr-4 text-sm focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all text-white"
                placeholder="••••••••"
              />
            </div>
          </div>

          <button 
            type="submit" 
            disabled={loading}
            className="w-full bg-primary hover:bg-primary/90 text-black font-semibold rounded-xl py-3 mt-6 transition-all flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {loading ? <Loader2 className="animate-spin" size={18} /> : "Sign In to Node"}
            {!loading && <ArrowRight size={18} />}
          </button>
        </form>

        <div className="mt-6 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <span className="h-px w-full bg-white/10"></span>
          <span>OR</span>
          <span className="h-px w-full bg-white/10"></span>
        </div>

        <button 
          onClick={handleGoogleLogin}
          type="button"
          disabled={loading}
          className="w-full mt-6 bg-white border border-white/10 hover:bg-white/90 text-black font-semibold rounded-xl py-3 transition-all flex items-center justify-center gap-3 disabled:opacity-50"
        >
          <svg viewBox="0 0 24 24" width="18" height="18" xmlns="http://www.w3.org/2000/svg"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
          Continue with Google
        </button>

        <p className="mt-8 text-center text-xs text-[#849389]">
          Don&apos;t have an account?{" "}
          <Link href="/signup" className="text-[#26c764] hover:underline font-semibold">
            Create Aetheron Node
          </Link>
        </p>
      </div>
    </div>
  );
}
