import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  "https://nudkbpzdqeflbiizogwk.supabase.co";

const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "sb_publishable_bw_ULpET94AQWw1OATl6KA_DB6l2PPJ";

// Browser and server-safe Supabase client singleton
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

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

export async function signInWithGoogle() {
  const redirectTo =
    typeof window !== "undefined"
      ? `${window.location.origin}/dashboard`
      : undefined;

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
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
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
}) {
  try {
    const { error } = await supabase.from("node_telemetry").upsert(
      {
        node_id: nodeData.nodeId,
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
}) {
  try {
    const { error } = await supabase.from("referrals").upsert(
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
