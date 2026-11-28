// Canonical dashboard location helpers.
//
// Production: the dashboard lives on the `app.` subdomain (app.aetheronnode.com),
// while the marketing site is served from the apex (aetheronnode.com). The proxy
// (web/src/proxy.ts) rewrites `/` and dashboard subpaths on the app subdomain to
// `/dashboard/*`, so linking to the app root is enough.
//
// Local/dev: there is no subdomain, so we fall back to the in-app `/dashboard`.

export const APP_ORIGIN = "https://app.aetheronnode.com";
export const IS_PRODUCTION = process.env.NODE_ENV === "production";

// Returns the href for a dashboard view. `subpath` is relative to /dashboard,
// e.g. "" -> dashboard home, "rewards" -> rewards page.
export function dashboardHref(subpath = ""): string {
  const clean = String(subpath).replace(/^\/+/, "");
  if (IS_PRODUCTION) {
    return clean ? `${APP_ORIGIN}/${clean}` : `${APP_ORIGIN}/`;
  }
  return clean ? `/dashboard/${clean}` : "/dashboard";
}

// Full-page navigation to a dashboard view (used for post-login handoff so the
// session cookie on `.aetheronnode.com` is picked up by the app subdomain).
export function goToDashboard(subpath = ""): void {
  if (typeof window !== "undefined") {
    window.location.href = dashboardHref(subpath);
  }
}

// Returns the href for an auth page (login/signup). In production these live on
// the app subdomain so the Supabase session cookie is written and read on the
// same host that runs the dashboard (no cross-subdomain bounce). On localhost we
// use the in-app path.
export function authHref(subpath = ""): string {
  const clean = String(subpath).replace(/^\/+/, "");
  if (IS_PRODUCTION) {
    return clean ? `${APP_ORIGIN}/${clean}` : `${APP_ORIGIN}/login`;
  }
  return clean ? `/${clean}` : "/login";
}