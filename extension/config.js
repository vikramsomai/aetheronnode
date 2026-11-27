// Aetheron Protocol Production Configuration (Manifest V3)

const AETHERON_CONFIG = {
  NAME: "Aetheron Node",
  VERSION: "2.0.0",
  NETWORK: "Epoch 1 Genesis",

  // Production and Development portal endpoints
  DEFAULT_PORTAL_ORIGIN: "https://aetheronnode.com",
  LOCAL_DEV_ORIGIN: "http://localhost:3000",

  // Supported dashboard matching patterns for browser tab sync
  SUPPORTED_PORTAL_PATTERNS: [
    "https://*.aetheronnode.com/*",
    "https://aetheronnode.com/*",
    "https://*.vercel.app/*",
    "http://localhost:3000/*",
    "http://127.0.0.1:3000/*",
  ],

  // Supabase Auth and Persistence Endpoints
  SUPABASE_URL: "https://nudkbpzdqeflbiizogwk.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_bw_ULpET94AQWw1OATl6KA_DB6l2PPJ",
  SUPABASE_AUTH_URL:
    "https://nudkbpzdqeflbiizogwk.supabase.co/auth/v1/token?grant_type=password",

  // Mining Parameters
  BASE_UPTIME_RATE_PER_MIN: 1.25,
  BANDWIDTH_RATE_PER_MB: 1.5,
  TELEMETRY_INTERVAL_SECONDS: 3,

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
