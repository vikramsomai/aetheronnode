import { NextResponse } from "next/server";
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

  // The database is the only source; no in-memory fallback.
  const data = await getReferralSummary(user.token, user.userId);
  if (!data) {
    return NextResponse.json(
      { success: false, error: "Referral data is temporarily unavailable." },
      { status: 503 }
    );
  }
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

// POST /api/referrals  { action: "link_signup", code }
// Links the signed-in user to the owner of `code` as their tier-1 referrer.
// The database decides eligibility: once per account, within 7 days of signup,
// never to yourself or to someone in your own downline.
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

  if (body.action !== "link_signup") {
    return NextResponse.json({ success: false, error: "Unsupported action." }, { status: 400 });
  }
  const code = typeof body.code === "string" ? body.code.trim().slice(0, 64) : "";
  if (!code) {
    return NextResponse.json({ success: false, error: "Referral code required" }, { status: 400 });
  }

  const parentUserId = await linkSignup(user.token, user.userId, code);
  return NextResponse.json({
    success: true,
    action: "link_signup",
    linked: { success: Boolean(parentUserId), parentUserId },
  });
}
