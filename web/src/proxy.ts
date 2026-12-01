import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Host-based routing (Next.js 16 `proxy` convention — replaces deprecated middleware.ts).
// Canonical hosts are https://aetheronnode.com (marketing) and https://app.aetheronnode.com
// (dashboard). Any other host variant (www., www.app., raw *.vercel.app) is normalized
// with an explicit redirect so .vercel.app URLs never leak into the address bar.
//
//   Rule A  www.aetheronnode.com      -> 308 https://aetheronnode.com/<path>
//   Rule B  www.app.aetheronnode.com  -> 308 https://app.aetheronnode.com/<path>
//   Rule C  app.aetheronnode.com      -> dashboard rewrites (/, /rewards, /history, ...)
//   Rule D  aetheronnode.com          -> landing at / ; /dashboard* -> 307 app subdomain

const APP_ORIGIN = "https://app.aetheronnode.com";
const ROOT_ORIGIN = "https://aetheronnode.com";

// Paths that look like static files in /public (logo.svg, icons, fonts, etc.).
// These are served as-is on every host and must never be rewritten to /dashboard/*.
const STATIC_ASSET_RE =
  /\.(?:svg|png|jpe?g|gif|webp|avif|ico|txt|xml|webmanifest|json|woff2?|ttf|eot|otf|map|mp4|webm)$/i;

// Paths that pass through untouched on the app subdomain so auth, the already
// dashboard-prefixed routes, and API calls keep working.
const PASSTHROUGH_PREFIXES = [
  "/dashboard",
  "/login",
  "/signup",
  "/privacy",
  "/terms",
  "/auth",
  "/api",
  "/_next",
];

function isPassthrough(pathname: string): boolean {
  return PASSTHROUGH_PREFIXES.some(
    (p) => pathname === p || pathname.startsWith(p + "/")
  );
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // The OAuth callback must pass through untouched on EVERY host so the ?code=...
  // query string and the PKCE cookies are never altered by a rewrite/redirect.
  if (pathname === "/auth/callback") {
    return NextResponse.next();
  }

  // Static public assets (logo.svg, icons, fonts, manifests, etc.) must be served
  // from /public on EVERY host. Without this, the app subdomain would rewrite
  // /logo.svg -> /dashboard/logo.svg and 404, breaking the dashboard logo.
  if (STATIC_ASSET_RE.test(pathname)) {
    return NextResponse.next();
  }

  const host = (
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    ""
  )
    .split(",")[0]
    .trim()
    .toLowerCase();

  const pathAndQuery = `${pathname}${search}`;

  // Rule E: any raw *.vercel.app host (production preview/deployment URLs) is
  // permanently redirected to the canonical domain so .vercel.app never leaks.
  // /dashboard* goes to the app subdomain; everything else to the apex.
  if (host.endsWith(".vercel.app")) {
    const target =
      pathname === "/dashboard" || pathname.startsWith("/dashboard/")
        ? APP_ORIGIN
        : ROOT_ORIGIN;
    return NextResponse.redirect(new URL(pathAndQuery, target), 308);
  }

  // Rule B: www.app.aetheronnode.com -> app.aetheronnode.com (308 permanent).
  if (host === "www.app.aetheronnode.com") {
    return NextResponse.redirect(new URL(pathAndQuery, APP_ORIGIN), 308);
  }

  // Rule A: www.aetheronnode.com -> apex (308 permanent).
  if (host === "www.aetheronnode.com") {
    return NextResponse.redirect(new URL(pathAndQuery, ROOT_ORIGIN), 308);
  }

  // Rule C: app.aetheronnode.com -> serve the dashboard.
  if (host === "app.aetheronnode.com") {
    if (isPassthrough(pathname)) {
      return NextResponse.next();
    }
    if (pathname === "/") {
      return NextResponse.rewrite(new URL("/dashboard", request.url));
    }
    // /rewards -> /dashboard/rewards, /history -> /dashboard/history, etc.
    return NextResponse.rewrite(new URL(`/dashboard${pathname}`, request.url));
  }

  // Rule D: aetheronnode.com (apex) -> marketing site; never redirect / to /dashboard.
  if (host === "aetheronnode.com") {
    // Auth + dashboard must happen on the app subdomain so the Supabase session
    // cookie (scoped to app.aetheronnode.com) is the one written and read. If a
    // user lands on the apex /login, /signup, or /dashboard, 307 them to the same
    // path on app.aetheronnode.com BEFORE any auth flow starts. This prevents the
    // cross-subdomain bounce (apex session != app session).
    if (
      pathname === "/login" ||
      pathname === "/signup" ||
      pathname === "/dashboard" ||
      pathname.startsWith("/dashboard/")
    ) {
      return NextResponse.redirect(
        new URL(pathAndQuery, APP_ORIGIN),
        307
      );
    }
    return NextResponse.next();
  }

  // Local dev (localhost) and any other host: pass through untouched.
  return NextResponse.next();
}

export const config = {
  // Run on everything except API routes and Next internals so auth + data keep
  // working and the proxy stays fast.
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)",
  ],
};