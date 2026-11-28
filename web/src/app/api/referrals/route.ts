import { NextResponse } from "next/server";
import {
  getReferralData,
  addReferral,
  registerReferee,
  cascadeRefereeYield,
  linkNewUserReferral,
} from "@/lib/nodeStore";
import { syncReferralToSupabase } from "@/lib/supabase";
import { verifyRequestUser } from "@/lib/auth";
import { getReferralSummary, linkSignup } from "@/lib/referrals";

// GET /api/referrals
// Returns the 3-Tier Aetheron Referral tree, stats, and milestone bonuses for the authenticated user.
export async function GET(req: Request) {
  const user = await verifyRequestUser(req);
  if (!user) {
    return NextResponse.json(
      {
        success: false,
        error: "Unauthorized: A valid authenticated session is required to inspect the referral tree.",
      },
      { status: 401 }
    );
  }

  // Prefer the database-backed summary (scales to millions); fall back to memory.
  const dbSummary = await getReferralSummary(user.token, user.userId);
  const data = dbSummary ?? getReferralData(user.userId, user.email);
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
// Handles referee registration and 3-tier point cascade. Identity comes from the JWT.
export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON body." }, { status: 400 });
  }

  const user = await verifyRequestUser(req);
  if (!user) {
    return NextResponse.json(
      { success: false, error: "Unauthorized: A valid authenticated session is required." },
      { status: 401 }
    );
  }
  const { userId, email: userEmail, token } = user;
  const action = body.action || "add";

  try {
    // 0. Signup Referral Linking (called on user creation). The parent is resolved
    //    only from the supplied referral code — never from a global "last active" user.
    if (action === "link_signup") {
      const { code } = body;
      if (!code) {
        return NextResponse.json(
          { success: false, error: "Referral code required" },
          { status: 400 }
        );
      }
      // Scalable path: resolve parent by code + create 3-tier edges in Postgres.
      const dbParent = await linkSignup(token, userId, String(code));
      if (dbParent) {
        return NextResponse.json({ success: true, action: "link_signup", linked: { success: true, parentUserId: dbParent } });
      }
      // Fallback to in-memory engine (dev / table not migrated yet).
      const linked = linkNewUserReferral({
        newUserId: userId,
        newUserEmail: user.email || userEmail || "",
        referralCode: String(code),
      });
      return NextResponse.json({ success: true, action: "link_signup", linked });
    }

    // 1. 3-Tier Point Cascade
    if (action === "cascade" || action === "simulate_cascade") {
      const { refereeId, addedHours = 5, addedMB = 20 } = body;
      if (!refereeId) {
        return NextResponse.json(
          { success: false, error: "refereeId is required for cascade" },
          { status: 400 }
        );
      }

      const result = cascadeRefereeYield(
        String(refereeId),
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
          token,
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
          token,
        }).catch(() => {});
      }

      return NextResponse.json({ success: true, action: "register", data: updated });
    }

    // 3. Fallback / Standard Referee addition
    const { email, code } = body;
    if (!email) {
      return NextResponse.json({ success: false, error: "Email required" }, { status: 400 });
    }
    const updated = addReferral(email, code || "AETH-VIP99", userId);
    return NextResponse.json({ success: true, action: "add", data: updated });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Failed to process referral" },
      { status: 500 }
    );
  }
}