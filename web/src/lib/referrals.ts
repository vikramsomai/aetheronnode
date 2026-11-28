import { userScopedClient } from "@/lib/supabase";

// Million-user-ready, database-backed 3-tier referral engine.
// All state lives in Postgres (referral_edges, referral_earnings, profiles.referral_code);
// no in-memory scans, O(1) code resolution, set-based commission via SQL functions.
// Every function returns null on failure so callers can fall back gracefully.

export interface DbRefereeNode {
  id: string;
  email: string;
  tier: number;
  parentRefereeId?: string | null;
  parentEmail?: string | null;
  pointsContributed: number;
  uptimeHours: number;
  status: string;
  joinedAt: string;
}

export interface DbReferralSummary {
  referralCode: string;
  tier1Count: number;
  tier2Count: number;
  tier3Count: number;
  tier1Earnings: number;
  tier2Earnings: number;
  tier3Earnings: number;
  milestonesReached: number;
  milestonePoints: number;
  totalReferralEarnings: number;
  welcomePoints: number;
  referrals: DbRefereeNode[];
}

// Resolve a referral code to the parent user id in O(1) via the unique index.
export async function findParentByCode(token: string, code: string): Promise<string | null> {
  try {
    const client = userScopedClient(token);
    const { data } = await client
      .from("profiles")
      .select("id")
      .eq("referral_code", code.trim().toUpperCase())
      .maybeSingle();
    return data?.id ?? null;
  } catch {
    return null;
  }
}

// Link a newly signed-up user to a parent (creates 3-tier edges). Returns parent id or null.
export async function linkSignup(token: string, childId: string, code: string): Promise<string | null> {
  try {
    const client = userScopedClient(token);
    const { data, error } = await client.rpc("link_referral_signup", {
      p_child: childId,
      p_code: code,
    });
    if (error) return null;
    return (data as string) ?? null;
  } catch {
    return null;
  }
}

// Propagate commission for a child's newly earned points up 3 tiers (20/10/5).
export async function recordCommission(
  token: string,
  childId: string,
  points: number
): Promise<boolean> {
  if (!Number.isFinite(points) || points <= 0) return false;
  try {
    const client = userScopedClient(token);
    const { error } = await client.rpc("apply_referral_commission", {
      p_child: childId,
      p_points: points,
    });
    return !error;
  } catch {
    return false;
  }
}

// Current cumulative points for a user (max across their device rows) from the DB.
export async function getNodeTotalPoints(token: string, userId: string): Promise<number> {
  try {
    const client = userScopedClient(token);
    const { data } = await client
      .from("node_telemetry")
      .select("total_points")
      .eq("user_id", userId)
      .order("total_points", { ascending: false })
      .limit(1)
      .maybeSingle();
    return Number(data?.total_points) || 0;
  } catch {
    return 0;
  }
}

// Build the full referral summary for the dashboard from the DB.
export async function getReferralSummary(
  token: string,
  userId: string
): Promise<DbReferralSummary | null> {
  try {
    const client = userScopedClient(token);

    const [edgesRes, earningsRes, profileRes] = await Promise.all([
      client
        .from("referral_edges")
        .select("child_id, child_email, tier, created_at")
        .eq("parent_id", userId),
      client
        .from("referral_earnings")
        .select("tier, points, child_id")
        .eq("user_id", userId),
      client.from("profiles").select("referral_code, welcome_points").eq("id", userId).maybeSingle(),
    ]);

    if (edgesRes.error || earningsRes.error) return null;

    const edges = edgesRes.data || [];
    const earnings = earningsRes.data || [];

    const sumByTier = (t: number) =>
      Math.round(
        earnings.filter((e) => e.tier === t).reduce((s, e) => s + Number(e.points || 0), 0) * 10
      ) / 10;

    const countByTier = (t: number) => edges.filter((e) => e.tier === t).length;

    const pointsByChild = new Map<string, number>();
    for (const e of earnings) {
      pointsByChild.set(e.child_id, (pointsByChild.get(e.child_id) || 0) + Number(e.points || 0));
    }

    const referrals: DbRefereeNode[] = edges
      .map((e) => ({
        id: e.child_id,
        email: e.child_email || "Node operator",
        tier: e.tier,
        parentRefereeId: userId,
        parentEmail: null,
        pointsContributed: Math.round((pointsByChild.get(e.child_id) || 0) * 10) / 10,
        uptimeHours: 0,
        status: "Active",
        joinedAt: e.created_at ? new Date(e.created_at).toLocaleDateString() : "Just now",
      }))
      .sort((a, b) => a.tier - b.tier);

    const tier1Earnings = sumByTier(1);
    const tier2Earnings = sumByTier(2);
    const tier3Earnings = sumByTier(3);
    const milestonePoints = 0;

    return {
      referralCode: profileRes.data?.referral_code || "",
      tier1Count: countByTier(1),
      tier2Count: countByTier(2),
      tier3Count: countByTier(3),
      tier1Earnings,
      tier2Earnings,
      tier3Earnings,
      milestonesReached: 0,
      milestonePoints,
      totalReferralEarnings:
        Math.round((tier1Earnings + tier2Earnings + tier3Earnings + milestonePoints) * 10) / 10,
      welcomePoints: Number(profileRes.data?.welcome_points) || 0,
      referrals,
    };
  } catch {
    return null;
  }
}