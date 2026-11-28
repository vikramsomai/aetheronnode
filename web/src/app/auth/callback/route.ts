import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

// OAuth (PKCE) callback route. Google redirects here with ?code=... after the user
// consents. We exchange the code for a Supabase session and write the auth cookies
// DIRECTLY onto the redirect response, so the browser lands on the dashboard with a
// fully populated session cookie. Any failure is surfaced on /login (never silent).
export const dynamic = "force-dynamic";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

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
  const isProd = process.env.NODE_ENV === "production";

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

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return NextResponse.redirect(
      new URL(
        `/login?error=${encodeURIComponent("Missing Supabase configuration.")}`,
        appOrigin
      )
    );
  }

  // Build the redirect response FIRST, then attach the exchanged session cookies
  // directly onto it. This is the reliable @supabase/ssr + Next.js route-handler
  // pattern: cookies are written to the same response that performs the redirect,
  // so no session is lost in flight.
  const response = NextResponse.redirect(new URL("/", appOrigin));

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(list) {
        list.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, {
            ...options,
            domain: isProd ? ".aetheronnode.com" : undefined,
            path: "/",
            sameSite: "lax",
            secure: isProd,
          });
        });
      },
    },
  });

  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(
    code
  );

  if (exchangeError) {
    return NextResponse.redirect(
      new URL(
        `/login?error=${encodeURIComponent(exchangeError.message)}`,
        appOrigin
      )
    );
  }

  // Success: land on the dashboard (app root rewrites to /dashboard) with the
  // session cookies already set on this redirect response.
  return response;
}