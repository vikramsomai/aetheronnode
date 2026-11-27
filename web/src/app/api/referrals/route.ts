import { NextResponse } from "next/server";
import {
  getReferralData,
  addReferral,
  registerReferee,
  cascadeRefereeYield,
} from "@/lib/nodeStore";
import { syncReferralToSupabase } from "@/lib/supabase";

// GET /api/referrals
// Returns the 3-Tier Aetheron Referral tree, stats, and milestone bonuses for the active user
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const userId = searchParams.get("userId") || req.headers.get("x-user-id") || null;
  const userEmail = searchParams.get("userEmail") || req.headers.get("x-user-email") || null;

  // Security gate: require active user session
  if (!userId) {
    return NextResponse.json(
      {
        success: false,
        error: "Unauthorized: Active authenticated session required to inspect referral tree.",
      },
      { status: 401 }
    );
  }

  const data = getReferralData(userId, userEmail);
  return NextResponse.json({
    success: true,
    data,
    tierMultipliers: {
      tier1: "20%",
      tier2: "10%",
      tier3: "5%",
    },
    milestoneRules: {
      uptimeHoursRequired: 100,
      refereeBonus: 5000,
      referrerBonus: 2500,
    },
  });
}

// POST /api/referrals
// Handles referee registration and interactive 3-tier point cascade simulations
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const action = body.action || "add";
    const userId = body.userId || null;
    const userEmail = body.userEmail || null;

    if (!userId) {
      return NextResponse.json(
        { success: false, error: "Unauthorized: Active user session required for referral operations." },
        { status: 401 }
      );
    }

    // 1. Interactive 3-Tier Point Cascade Simulation
    if (action === "cascade" || action === "simulate_cascade") {
      const { refereeId, addedHours = 5, addedMB = 20 } = body;
      if (!refereeId) {
        return NextResponse.json(
          { success: false, error: "refereeId is required for cascade simulation" },
          { status: 400 }
        );
      }

      const result = cascadeRefereeYield(
        refereeId,
        Number(addedHours),
        Number(addedMB),
        userId
      );

      if (!result.success) {
        return NextResponse.json(
          { success: false, error: "Referee not found" },
          { status: 404 }
        );
      }

      if (result.referee) {
        syncReferralToSupabase({
          id: result.referee.id,
          email: result.referee.email,
          tier: result.referee.tier,
          parentRefereeId: result.referee.parentRefereeId,
          parentEmail: result.referee.parentEmail,
          pointsContributed: result.referee.pointsContributed,
          uptimeHours: result.referee.uptimeHours,
          status: result.referee.status,
        }).catch(() => {});
      }

      return NextResponse.json({
        success: true,
        action: "cascade",
        referee: result.referee,
        commissionCut: result.commissionCut,
        milestoneTriggered: result.milestoneTriggered,
        data: result.referralData,
      });
    }

    // 2. Register Referee into 3-Tier Family Tree
    if (action === "register") {
      const { email, code, tier = 1, parentRefereeId } = body;
      if (!email) {
        return NextResponse.json(
          { success: false, error: "Email is required" },
          { status: 400 }
        );
      }

      const targetTier = (Number(tier) === 2 ? 2 : Number(tier) === 3 ? 3 : 1) as 1 | 2 | 3;
      const updated = registerReferee({
        email,
        code: code || "AETH-VIP99",
        tier: targetTier,
        parentRefereeId: parentRefereeId || null,
        userId,
      });

      const newRef = updated.referrals[0];
      if (newRef) {
        syncReferralToSupabase({
          id: newRef.id,
          email: newRef.email,
          tier: newRef.tier,
          parentRefereeId: newRef.parentRefereeId,
          parentEmail: newRef.parentEmail,
          pointsContributed: newRef.pointsContributed,
          uptimeHours: newRef.uptimeHours,
          status: newRef.status,
        }).catch(() => {});
      }

      return NextResponse.json({
        success: true,
        action: "register",
        data: updated,
      });
    }

    // 3. Fallback / Standard Referee addition
    const { email, code } = body;
    if (!email) {
      return NextResponse.json(
        { success: false, error: "Email required" },
        { status: 400 }
      );
    }
    const updated = addReferral(email, code || "AETH-VIP99", userId);
    return NextResponse.json({ success: true, action: "add", data: updated });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || "Failed to process referral" },
      { status: 500 }
    );
  }
}

