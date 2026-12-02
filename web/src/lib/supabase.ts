import { createBrowserClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import type { AetheronFleetState, DailyEpochStat } from "@/lib/nodeStore";
import { getEpochInfo } from "@/lib/epoch";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  throw new Error(
    "Missing Supabase configuration. Set NEXT_PUBLIC_SUPABASE_URL and " +
      "NEXT_PUBLIC_SUPABASE_ANON_KEY in the environment (e.g. web/.env.local)."
  );
}

// Browser and server-safe Supabase client singleton.
//
// In production the dashboard is split across `aetheronnode.com` (marketing) and
// `app.aetheronnode.com` (app). We use the PKCE flow (@supabase/ssr) with the auth
// cookies scoped to `.aetheronnode.com` so the code verifier and session are shared
// across both subdomains, and the server callback route (/auth/callback) exchanges
// the OAuth code. In dev (localhost) a parent-domain cookie cannot be set, so the
// default host-only cookie is used.
const isProd = process.env.NODE_ENV === "production";

// Cookie options for the PKCE code_verifier + session. In production on the
// *.aetheronnode.com hosts we scope cookies to the parent domain so the browser
// client (which writes the code_verifier) and the server /auth/callback route
// (which reads it and writes the session) agree on the same cookie jar. On
// localhost we use the default host-only cookie (a parent-domain cookie cannot
// be set there). `secure` follows the actual page protocol.
const hostname = typeof window !== "undefined" ? window.location.hostname : "";
const isHttps = typeof window !== "undefined" && window.location.protocol === "https:";
const cookieOptions = isProd
  ? {
      domain: hostname.endsWith("aetheronnode.com") ? ".aetheronnode.com" : undefined,
      path: "/",
      sameSite: "lax" as const,
      secure: isHttps,
    }
  : undefined;

export const supabase = createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    flowType: "pkce",
    detectSessionInUrl: false, // the server /auth/callback route handles the code exchange
  },
  cookieOptions,
});

// Server-side client scoped to a user's JWT so RLS (auth.uid() = user_id) applies.
export function userScopedClient(token: string) {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error("Missing Supabase configuration (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY).");
  }
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// Reads the user's persisted node telemetry (source of truth for cross-instance sync).
// Returns null when the table is unavailable so callers can fall back to memory.
export async function fetchUserNodes(token: string): Promise<any[] | null> {
  try {
    const client = userScopedClient(token);
    const { data, error } = await client
      .from("node_telemetry")
      .select("*")
      .order("last_ping", { ascending: false });
    if (error) return null;
    return data || [];
  } catch {
    return null;
  }
}

// Persists a baseline demo fleet for a user so the dashboard is populated and the
// `node_telemetry` table is non-empty without the extension running. Writes are
// RLS-scoped to the user's own JWT. `node_telemetry` allows client upserts; profile
// and daily-stat writes are best-effort (they require INSERT policies / the signup
// trigger) and fail silently otherwise.
export async function seedUserBaselineToSupabase(params: {
  userId: string;
  email: string;
  token: string;
  state: AetheronFleetState;
}) {
  // Hard gate: never fabricate telemetry/points unless demo seeding is explicitly
  // enabled. Production users persist only real extension heartbeats.
  if (process.env.ENABLE_DEMO_SEED !== "true") return;
  const { userId, email, token, state } = params;
  try {
    const client = userScopedClient(token);

    // node_telemetry: one row per device (RLS "upsert own nodes" permits this).
    // The primary extension row uses the same node_id the live extension writes
    // (`node-<uid8>`) so a later real heartbeat updates this row instead of
    // creating a duplicate.
    for (const d of state.devices) {
      const nodeId =
        d.deviceType === "extension"
          ? `node-${userId.slice(0, 8)}`
          : `${d.deviceId}-${userId.slice(0, 8)}`;
      await client.from("node_telemetry").upsert(
        {
          node_id: nodeId,
          user_id: userId,
          user_email: email || null,
          device_id: d.deviceId,
          device_name: d.deviceName,
          device_type: d.deviceType,
          ip_address: d.ipAddress || "127.0.0.1",
          ip_type: d.ipType,
          network_quality: d.networkQuality,
          is_connected: d.isConnected,
          uptime_seconds: d.uptimeSeconds,
          data_processed_mb: d.dataProcessedMB,
          uptime_points: d.uptimePoints,
          network_points: d.networkPoints,
          total_points: d.totalPoints,
          mining_rate_per_min: d.miningRatePerMin,
          last_ping: new Date(d.lastPing || Date.now()).toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "node_id" }
      );
    }

    // daily_epoch_stats: best-effort (needs an INSERT policy or SECURITY DEFINER fn).
    const currentEpoch = getEpochInfo().ledgerMonth;
    for (const day of state.dailyEpochStats) {
      if (!day.isLive && (day.totalPoints || 0) <= 0) continue;
      await client.from("daily_epoch_stats").upsert(
        {
          user_id: userId,
          epoch: currentEpoch,
          day_number: day.dayNumber,
          date_label: day.date,
          uptime_hours: day.uptimeHours,
          data_mb: day.dataMB,
          uptime_points: day.uptimePoints,
          bandwidth_points: day.bandwidthPoints,
          referral_points: day.referralPoints,
          total_points: day.totalPoints,
          is_live: Boolean(day.isLive),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,epoch,day_number" }
      );
    }
  } catch (err: any) {
    console.warn("Supabase baseline seed note:", err?.message || err);
  }
}

// Loads the user's connection streak + welcome-boost state from their profile.
export async function fetchProfileStreak(
  token: string,
  userId: string
): Promise<{
  streakDays: number;
  currentStreak: number;
  lastStreakDate: string | null;
  lastDailyClaimDate: string | null;
  welcomeBoostPaid: boolean;
} | null> {
  try {
    const client = userScopedClient(token);
    const { data, error } = await client
      .from("profiles")
      .select("streak_days, current_streak, last_streak_date, last_daily_claim_date, welcome_boost_paid")
      .eq("id", userId)
      .maybeSingle();
    if (error || !data) return null;
    const streak = Number(data.current_streak ?? data.streak_days) || 0;
    return {
      streakDays: streak,
      currentStreak: streak,
      lastStreakDate: data.last_streak_date || null,
      lastDailyClaimDate: data.last_daily_claim_date || null,
      welcomeBoostPaid: Boolean(data.welcome_boost_paid),
    };
  } catch {
    return null;
  }
}

// 1-Click Daily Bonus Claim RPC caller
export async function claimDailyBonusRpc(
  token: string,
  userId: string
): Promise<{
  success: boolean;
  claimed_points?: number;
  new_total_points?: number;
  current_streak?: number;
  claim_date?: string;
  rank_name?: string;
  already_claimed?: boolean;
  eligible?: boolean;
  uptime_minutes?: number;
  required_minutes?: number;
  error?: string;
} | null> {
  try {
    const client = userScopedClient(token);
    const { data, error } = await client.rpc("claim_daily_bonus", {
      p_user_id: userId,
    });
    if (error) {
      console.warn("claim_daily_bonus RPC note:", error.message);
      return null;
    }
    return data;
  } catch (err: any) {
    console.warn("claim_daily_bonus RPC exception:", err?.message || err);
    return null;
  }
}

// Loads persisted daily epoch stats so the chart survives a server restart.
export async function fetchUserDailyStats(
  token: string,
  userId: string,
  epoch?: number
): Promise<DailyEpochStat[] | null> {
  try {
    const targetEpoch = epoch ?? getEpochInfo().ledgerMonth;
    const client = userScopedClient(token);
    const { data, error } = await client
      .from("daily_epoch_stats")
      .select(
        "day_number, date_label, uptime_hours, data_mb, uptime_points, bandwidth_points, referral_points, total_points, is_live"
      )
      .eq("user_id", userId)
      .eq("epoch", targetEpoch)
      .order("day_number", { ascending: true });
    if (error || !data) return null;
    return data.map((r: any) => ({
      date: r.date_label,
      dayNumber: r.day_number,
      uptimeHours: Number(r.uptime_hours) || 0,
      dataMB: Number(r.data_mb) || 0,
      uptimePoints: Number(r.uptime_points) || 0,
      bandwidthPoints: Number(r.bandwidth_points) || 0,
      referralPoints: Number(r.referral_points) || 0,
      totalPoints: Number(r.total_points) || 0,
      isLive: Boolean(r.is_live),
      isUpcoming: false,
    }));
  } catch {
    return null;
  }
}

// ==========================================
// Authentication Utilities
// ==========================================

export async function signUpWithEmail(
  email: string,
  password: string,
  metadata?: Record<string, any>
) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: metadata || {},
      emailRedirectTo: postAuthRedirect(),
    },
  });
  if (error) throw error;
  return data;
}

export async function signInWithEmail(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  if (error) throw error;
  return data;
}

// Post-authentication landing URL. Always the canonical callback on the CURRENT
// origin (app.aetheronnode.com in production, localhost in dev) so the PKCE code
// verifier cookie — scoped to this origin's host — is present when the server
// /auth/callback route exchanges the code. Never falls back to a *.vercel.app URL.
function postAuthRedirect(): string | undefined {
  if (typeof window === "undefined") return undefined;
  return `${window.location.origin}/auth/callback`;
}

export async function signInWithGoogle() {
  const redirectTo = postAuthRedirect();

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo,
    },
  });
  if (error) throw error;
  return data;
}

export async function signOut() {
  try {
    // Scope 'local' clears only the current browser tab session without
    // revoking the refresh token on Supabase, keeping independent extension
    // background nodes running. Never fall back to global signOut here.
    await supabase.auth.signOut({ scope: "local" });
  } catch {
    // Best-effort local cache cleanup
  }
  if (typeof window !== "undefined") {
    localStorage.removeItem("aetheron_auth_user");
    localStorage.removeItem("grass_auth_user");
  }
}

export async function getCurrentUser() {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user;
}

export async function getCurrentSession() {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return session;
}

export function onAuthStateChange(
  callback: (event: string, session: any) => void
) {
  const {
    data: { subscription },
  } = supabase.auth.onAuthStateChange((event, session) => {
    callback(event, session);
  });
  return subscription;
}

// ==========================================
// Database & Telemetry Persistence Utilities
// ==========================================

// Upserts node telemetry into Supabase `node_telemetry` table (falls back gracefully if table not yet migrated)
export async function syncNodeToSupabase(nodeData: {
  nodeId: string;
  deviceId?: string;
  deviceName?: string;
  userId?: string;
  userEmail?: string;
  ipAddress?: string;
  ipType?: string;
  networkQuality?: number;
  isConnected?: boolean;
  uptimeSeconds?: number;
  dataProcessedMB?: number;
  uptimePoints?: number;
  networkPoints?: number;
  totalPoints?: number;
  token?: string;
}) {
  try {
    const client = nodeData.token ? userScopedClient(nodeData.token) : supabase;
    const { error } = await client.from("node_telemetry").upsert(
      {
        node_id: nodeData.nodeId,
        device_id: nodeData.deviceId || nodeData.nodeId,
        device_name: nodeData.deviceName || "Chrome Node",
        user_id: nodeData.userId,
        user_email: nodeData.userEmail,
        ip_address: nodeData.ipAddress,
        ip_type: nodeData.ipType,
        network_quality: nodeData.networkQuality,
        is_connected: nodeData.isConnected,
        uptime_seconds: nodeData.uptimeSeconds,
        data_processed_mb: nodeData.dataProcessedMB,
        uptime_points: nodeData.uptimePoints,
        network_points: nodeData.networkPoints,
        total_points: nodeData.totalPoints,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "node_id" }
    );
    if (error) {
      // Table might not exist yet; non-blocking
      console.warn("Supabase node sync note:", error.message);
    }
  } catch (err: any) {
    console.warn("Supabase node sync exception:", err.message);
  }
}

// Saves referral registration to Supabase `referrals` table
export async function syncReferralToSupabase(refData: {
  id: string;
  email: string;
  tier: number;
  parentRefereeId?: string | null;
  parentEmail?: string | null;
  pointsContributed: number;
  uptimeHours: number;
  status: string;
  token?: string;
}) {
  try {
    const client = refData.token ? userScopedClient(refData.token) : supabase;
    const { error } = await client.from("referrals").upsert(
      {
        id: refData.id,
        email: refData.email,
        tier: refData.tier,
        parent_id: refData.parentRefereeId || null,
        parent_email: refData.parentEmail || null,
        points_contributed: refData.pointsContributed,
        uptime_hours: refData.uptimeHours,
        status: refData.status,
        created_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );
    if (error) {
      console.warn("Supabase referral sync note:", error.message);
    }
  } catch (err: any) {
    console.warn("Supabase referral sync exception:", err.message);
  }
}

// ==========================================
// Permanent Web3 Wallet Persistence Utilities
// ==========================================

export interface StoredWallet {
  address: string;
  chain: string;
  name: string;
  isReal?: boolean;
}

// Permanently saves connected wallet in Supabase profiles table AND persistent local storage
export async function saveWalletPermanently(
  userId: string | undefined,
  wallet: StoredWallet
) {
  // 1. Instant local persistence across all storage keys
  if (typeof window !== "undefined") {
    localStorage.setItem("aetheron_wallet", JSON.stringify(wallet));
    localStorage.setItem("aetheron_connected_wallet", JSON.stringify(wallet));
  }

  // 2. Permanent Cloud Database persistence in Supabase
  if (userId) {
    try {
      const { error } = await supabase
        .from("profiles")
        .update({
          wallet_address: wallet.address,
          updated_at: new Date().toISOString(),
        })
        .eq("id", userId);

      if (error) {
        console.warn("Supabase permanent wallet update note:", error.message);
      }
    } catch (err: any) {
      console.warn("Supabase wallet save exception:", err.message);
    }
  }
}

// Disconnects and removes wallet from both local cache and Supabase database
export async function disconnectWalletPermanently(userId?: string) {
  if (typeof window !== "undefined") {
    localStorage.removeItem("aetheron_wallet");
    localStorage.removeItem("aetheron_connected_wallet");
    localStorage.removeItem("grass_connected_wallet");
  }

  if (userId) {
    try {
      await supabase
        .from("profiles")
        .update({
          wallet_address: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", userId);
    } catch (err) {
      console.warn("Disconnect wallet Supabase update exception:", err);
    }
  }
}

// Retrieves permanently stored wallet from Supabase cloud (with fallback to local storage)
export async function getPermanentWallet(
  userId?: string
): Promise<StoredWallet | null> {
  // 1. Query Supabase cloud profile if user is authenticated
  if (userId) {
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select("wallet_address")
        .eq("id", userId)
        .maybeSingle();

      if (!error && data?.wallet_address) {
        const isEvm = data.wallet_address.startsWith("0x");
        const wallet: StoredWallet = {
          address: data.wallet_address,
          chain: isEvm ? "ethereum" : "solana",
          name: isEvm ? "EVM Mainnet" : "Solana Mainnet",
          isReal: true,
        };
        // Mirror to local cache for instant future loads
        if (typeof window !== "undefined") {
          localStorage.setItem("aetheron_wallet", JSON.stringify(wallet));
        }
        return wallet;
      }
    } catch (err) {
      console.warn("Supabase wallet query note:", err);
    }
  }

  // 2. Fallback to local storage
  if (typeof window !== "undefined") {
    const saved =
      localStorage.getItem("aetheron_wallet") ||
      localStorage.getItem("aetheron_connected_wallet") ||
      localStorage.getItem("grass_connected_wallet");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {}
    }
  }

  return null;
}

// ==========================================
// Authoritative RPCs (SECURITY DEFINER)
// All point/telemetry mutation flows through these so the API roles never write
// the tokenomics tables directly. See supabase/schema.sql sections 9 & 10.
// ==========================================

export interface HeartbeatResult {
  node_id: string;
  uptime_seconds: number;
  data_processed_mb: number;
  uptime_points: number;
  network_points: number;
  total_points: number;
  network_quality: number;
  is_connected: boolean;
  profile_total_points: number;
  rank_name: string;
  today_points?: number;
  current_streak?: number;
  streak_days?: number;
  streak_multiplier?: number;
  pioneer_multiplier?: number;
  milestone_awarded?: number;
  welcome_boost_awarded?: number;
  ip_type?: string;
  ip_limited?: boolean;
  throttled?: boolean;
}

// Records one node heartbeat atomically (telemetry + daily stats + profile + referral).
// Returns the database result, or the database error message on failure.
export async function recordNodeHeartbeatRpc(
  token: string,
  params: {
    userId: string;
    deviceId: string;
    nodeId?: string | null;
    deviceName?: string;
    deviceType?: string;
    ipAddress?: string | null;
    ipType?: string;
    quality?: number;
    isConnected?: boolean;
    addedMb?: number;
  }
): Promise<{ data: HeartbeatResult | null; error: string | null }> {
  try {
    const client = userScopedClient(token);
    const { data, error } = await client.rpc("record_node_heartbeat", {
      p_user_id: params.userId,
      p_device_id: params.deviceId,
      p_device_name: params.deviceName ?? "Chrome Node",
      p_device_type: params.deviceType ?? "extension",
      p_ip_address: params.ipAddress ?? null,
      p_ip_type: params.ipType ?? "residential",
      p_quality: params.quality ?? 0,
      p_is_connected: params.isConnected ?? true,
      p_node_id: params.nodeId ?? null,
      p_added_mb: params.addedMb ?? 0,
    });
    if (error) {
      console.warn("record_node_heartbeat RPC note:", error.message);
      return { data: null, error: error.message };
    }
    return { data: (data as HeartbeatResult) ?? null, error: data ? null : "empty result" };
  } catch (err: any) {
    console.warn("record_node_heartbeat RPC exception:", err?.message || err);
    return { data: null, error: String(err?.message || err) };
  }
}

// Toggles a device's connection state via RPC (API roles cannot UPDATE node_telemetry).
export async function setNodeConnectionRpc(
  token: string,
  userId: string,
  nodeId: string,
  isConnected: boolean
): Promise<boolean> {
  try {
    const client = userScopedClient(token);
    const { error } = await client.rpc("set_node_connection", {
      p_user_id: userId,
      p_node_id: nodeId,
      p_is_connected: isConnected,
    });
    if (error) {
      console.warn("set_node_connection RPC note:", error.message);
      return false;
    }
    return true;
  } catch (err: any) {
    console.warn("set_node_connection RPC exception:", err?.message || err);
    return false;
  }
}

// Deletes one of the caller's own devices. Returns rows removed, or null on error.
export async function removeNodeRpc(token: string, nodeId: string): Promise<number | null> {
  try {
    const client = userScopedClient(token);
    const { data, error } = await client.rpc("remove_node", { p_node_id: nodeId });
    if (error) {
      console.warn("remove_node RPC note:", error.message);
      return null;
    }
    return Number((data as any)?.removed) || 0;
  } catch (err: any) {
    console.warn("remove_node RPC exception:", err?.message || err);
    return null;
  }
}
