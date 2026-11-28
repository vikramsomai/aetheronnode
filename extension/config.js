// Aetheron Protocol Production Configuration (Manifest V3)

const AETHERON_CONFIG = {
  NAME: "Aetheron Node",
  VERSION: "2.1.9",
  NETWORK: "Epoch 1 Genesis",

  // Production dashboard endpoint (the app lives on the `app.` subdomain;
  // the apex aetheronnode.com serves the marketing site).
  DEFAULT_PORTAL_ORIGIN: "https://app.aetheronnode.com",

  // Supported dashboard matching patterns for browser tab sync.
  // Locked to the production Aetheron portal + app subdomain only
  // (no vercel/staging/localhost).
  SUPPORTED_PORTAL_PATTERNS: [
    "https://app.aetheronnode.com/*",
    "https://*.aetheronnode.com/*",
    "https://aetheronnode.com/*",
  ],

  // Supabase Auth and Persistence Endpoints
  SUPABASE_URL: "https://nudkbpzdqeflbiizogwk.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_bw_ULpET94AQWw1OATl6KA_DB6l2PPJ",
  SUPABASE_AUTH_URL:
    "https://nudkbpzdqeflbiizogwk.supabase.co/auth/v1/token?grant_type=password",

  // Node Telemetry Parameters (Uptime Rate / Epoch Points)
  BASE_UPTIME_RATE_PER_MIN: 1.25,
  BANDWIDTH_RATE_PER_MB: 1.5,
  TELEMETRY_INTERVAL_SECONDS: 3,

  // Curated, safe allowlist of public endpoints used for real RTT latency &
  // stability benchmarking. All three are SAME-ORIGIN paths resolved against the
  // active portal origin (aetheronnode.com / app.aetheronnode.com), so the host
  // lock in the build audit is respected — the extension only ever contacts these
  // fixed same-origin public endpoints and never proxies or routes user traffic.
  LATENCY_PROBE_PATHS: [
    "/api/health",
    "/api/network/stats",
    "/",
  ],
  LATENCY_PROBE_SAMPLES: 3,

  // Helper to resolve active portal URL
  resolvePortalOrigin(savedOrigin) {
    if (savedOrigin && typeof savedOrigin === "string" && savedOrigin.startsWith("http")) {
      return savedOrigin;
    }
    return this.DEFAULT_PORTAL_ORIGIN;
  },
};

// Export for module environments if needed
if (typeof module !== "undefined" && module.exports) {
  module.exports = AETHERON_CONFIG;
}
