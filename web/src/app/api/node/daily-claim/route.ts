import { NextResponse } from "next/server";
import { verifyRequestUser } from "@/lib/auth";
import { claimDailyBonusRpc } from "@/lib/supabase";

export const dynamic = "force-dynamic";

// POST /api/node/daily-claim
// Awards +50 loyalty points once per UTC calendar day after the user logs at least 30 minutes of node uptime today.
export async function POST(req: Request) {
  const user = await verifyRequestUser(req);
  if (!user) {
    return NextResponse.json(
      { success: false, error: "Unauthorized: A valid session is required to claim the daily bonus." },
      { status: 401 }
    );
  }

  const { userId, token } = user;

  // The claim is only ever made by the atomic claim_daily_bonus RPC: it holds a
  // row lock (no double claims) and is the only path allowed to write points.
  const rpcResult = await claimDailyBonusRpc(token, userId);
  if (!rpcResult) {
    return NextResponse.json(
      { success: false, error: "Daily claim is temporarily unavailable. Please try again." },
      { status: 503 }
    );
  }
  return NextResponse.json(rpcResult, { status: rpcResult.success ? 200 : 400 });
}
