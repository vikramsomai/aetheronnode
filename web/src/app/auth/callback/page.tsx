"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Loader2, AlertCircle } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { goToDashboard } from "@/lib/appUrl";
import { authedFetch } from "@/lib/clientFetch";

const PENDING_REF_KEY = "aetheron_pending_ref_code";

// Google sign-ups cannot carry the referral code through OAuth, so /signup stores
// it locally and we link it here once the session exists. The database ignores
// it unless this is a new account that has no referrer yet.
async function linkPendingReferral() {
  let code: string | null = null;
  try {
    code = localStorage.getItem(PENDING_REF_KEY);
  } catch {
    return;
  }
  if (!code) return;
  try {
    await authedFetch("/api/referrals", {
      method: "POST",
      body: JSON.stringify({ action: "link_signup", code }),
    });
  } catch {
    // best-effort: never block sign-in on referral linking
  } finally {
    try {
      localStorage.removeItem(PENDING_REF_KEY);
    } catch {}
  }
}

// Client-side OAuth (PKCE) callback.
//
// The PKCE `code_verifier` is stored by the SAME browser Supabase client
// (createBrowserClient) that initiated signInWithOAuth. Exchanging the code here,
// in the browser, guarantees the verifier is available — there is no server/browser
// storage mismatch. On success the session is persisted by the browser client and
// we hand off to the dashboard; on failure we surface the exact error on /login.
function CallbackContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      const code = searchParams.get("code");
      const err = searchParams.get("error");
      const errDesc = searchParams.get("error_description");

      // Provider returned an error (e.g. user denied consent).
      if (err) {
        const message = errDesc || err;
        if (!cancelled) setError(message);
        return;
      }

      if (!code) {
        if (!cancelled) setError("missing_code");
        return;
      }

      try {
        const { error: exchangeError } =
          await supabase.auth.exchangeCodeForSession(code);
        if (exchangeError) {
          if (!cancelled) setError(exchangeError.message);
          return;
        }

        // Confirm a real session exists before leaving the callback.
        const { data } = await supabase.auth.getSession();
        if (!data.session?.user) {
          if (!cancelled) setError("Session could not be established.");
          return;
        }

        await linkPendingReferral();
        if (!cancelled) goToDashboard();
      } catch (e) {
        if (!cancelled)
          setError(e instanceof Error ? e.message : "OAuth exchange failed.");
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [searchParams]);

  if (error) {
    return (
      <div className="min-h-screen bg-[#090c0a] flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md p-8 rounded-2xl bg-[#111613] border border-white/[0.08] text-center space-y-4">
          <AlertCircle className="mx-auto text-destructive" size={32} />
          <h1 className="text-lg font-bold text-white">Sign-in failed</h1>
          <p className="text-sm text-destructive break-words">{error}</p>
          <button
            onClick={() => router.replace("/login")}
            className="px-5 py-2.5 rounded-xl bg-primary text-black font-semibold text-sm hover:bg-primary/90 transition-all"
          >
            Back to Login
          </button>
          <p className="text-xs text-[#849389]">
            Having trouble?{" "}
            <Link href="/login" className="text-[#26c764] hover:underline font-semibold">
              Try again
            </Link>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#090c0a] flex flex-col items-center justify-center gap-4">
      <Loader2 className="animate-spin text-primary" size={40} />
      <span className="text-xs font-mono uppercase tracking-widest text-muted-foreground">
        Completing Google Sign-In...
      </span>
    </div>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#090c0a] flex items-center justify-center">
          <Loader2 className="animate-spin text-primary" size={40} />
        </div>
      }
    >
      <CallbackContent />
    </Suspense>
  );
}