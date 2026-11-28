import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Host-based subdomain routing (Next.js 16 `proxy` convention — replaces the
// deprecated `middleware.ts`).
//
//   app.aetheronnode.com  -> serves the dashboard
//     /            -> /dashboard        (rewrite)
//     /rewards     -> /dashboard/rewards (rewrite)
//     /history     -> /dashboard/history
//     /profile     -> /dashboard/profile
//     /settings    -> /dashboard/settings
//     /dashboard, /login, /signup, /privacy, /api, /_next -> untouched
//
//   aetheronnode.com / www.aetheronnode.com -> marketing site at /
//     /dashboard*  -> 302 to https://app.aetheronnode.com/ (canonical dashboard)

const APP_ORIGIN = "https://app.aetheronnode.com";

// Paths that must pass through untouched on the app subdomain so auth, the
// already-prefixed dashboard routes, and API calls keep working.
const PASSTHROUGH_PREFIXES = [
  "/dashboard",
  "/login",
  "/signup",
  "/privacy",
  "/api",
  "/_next",
];

function isPassthrough(pathname: string): boolean {
  return PASSTHROUGH_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(p + "/")
  );
}

export function proxy(request: NextRequest) {
  const host = (
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    ""
  )
    .split(",")[0]
    .trim()
    .toLowerCase();

  const { pathname } = request.nextUrl;

  const isAppSubdomain = host === "app.aetheronnode.com" || host.startsWith("app.");
  const isRootDomain =
    host === "aetheronnode.com" || host === "www.aetheronnode.com";

  if (isAppSubdomain) {
    if (isPassthrough(pathname)) {
      return NextResponse.next();
    }
    if (pathname === "/") {
      return NextResponse.rewrite(new URL("/dashboard", request.url));
    }
    // /rewards -> /dashboard/rewards, etc.
    return NextResponse.rewrite(new URL(`/dashboard${pathname}`, request.url));
  }

  if (isRootDomain) {
    // Send direct dashboard hits on the apex to the canonical app subdomain.
    // (In local dev the host is localhost, so this branch never runs there.)
    if (pathname === "/dashboard" || pathname.startsWith("/dashboard/")) {
      return NextResponse.redirect(new URL("/", APP_ORIGIN));
    }
    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  // Run on everything except API routes and Next internals so auth + data keep
  // working and the proxy stays fast.
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)",
  ],
};