import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createServerSupabase } from "@/lib/supabaseServer";

// OAuth (PKCE) callback route. Google redirects here with ?code=... after the user
// consents. We exchange the code for a Supabase session (setting the auth cookies on
// this response) and redirect cleanly to the dashboard. Errors are surfaced on /login.
export const dynamic = "force-dynamic";

// Resolve the canonical app origin from the forwarded host so the redirect target is
// always https://app.aetheronnode.com in production (never a raw *.vercel.app host).
function resolveAppOrigin(request: NextRequest): string {
  const host = (
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    ""
  )
    .split(",")[0]
    .trim()
    .toLowerCase();
  const proto = request.headers.get("x-forwarded-proto") || "https";
  const isLocal =
    host === "localhost" || host === "127.0.0.1" || host.endsWith(".localhost");
  if (isLocal) return `${proto}://${host || "localhost:3000"}`;
  return "https://app.aetheronnode.com";
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const error = searchParams.get("error");
  const errorDescription = searchParams.get("error_description");
  const appOrigin = resolveAppOrigin(request);

  // Provider returned an error (e.g. user denied consent).
  if (error) {
    const message = errorDescription || error;
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(message)}`, appOrigin)
    );
  }

  if (!code) {
    return NextResponse.redirect(
      new URL("/login?error=missing_code", appOrigin)
    );
  }

  const supabase = await createServerSupabase();
  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);

  if (exchangeError) {
    return NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(exchangeError.message)}`, appOrigin)
    );
  }

  // Success: land on the dashboard (app root rewrites to /dashboard).
  return NextResponse.redirect(new URL("/", appOrigin));
}