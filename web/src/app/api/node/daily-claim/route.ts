import { NextResponse } from "next/server";
import { verifyRequestUser } from "@/lib/auth";
import { claimDailyBonusRpc, userScopedClient } from "@/lib/supabase";
import { getEpochInfo } from "@/lib/epoch";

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

  // 1. Try atomic PostgreSQL RPC first
  try {
    const rpcResult = await claimDailyBonusRpc(token, userId);
    if (rpcResult) {
      if (!rpcResult.success) {
        return NextResponse.json(rpcResult, { status: 400 });
      }
      return NextResponse.json(rpcResult);
    }
  } catch (e: any) {
    console.warn("daily-claim RPC attempt bypassed:", e?.message || e);
  }

  // 2. Direct fallback (in case RPC migration is not yet applied in Supabase)
  try {
    const client = userScopedClient(token);
    const nowUtc = new Date();
    const todayDate = nowUtc.toISOString().split("T")[0]; // YYYY-MM-DD UTC
    const epochInfo = getEpochInfo(nowUtc);
    const currentEpoch = epochInfo.epochNumber;
    const currentDay = epochInfo.currentDayOfEpoch;

    // Check profile claim status
    const { data: profile, error: profileErr } = await client
      .from("profiles")
      .select("id, total_points, current_streak, streak_days, last_daily_claim_date, rank_name")
      .eq("id", userId)
      .maybeSingle();

    if (profileErr || !profile) {
      return NextResponse.json(
        { success: false, error: "Profile not found." },
        { status: 404 }
      );
    }

    if (profile.last_daily_claim_date === todayDate) {
      return NextResponse.json(
        {
          success: false,
          already_claimed: true,
          error: "Daily bonus already claimed for today (UTC). Next claim available at 00:00 UTC.",
          last_claim_date: profile.last_daily_claim_date,
        },
        { status: 400 }
      );
    }

    // Check uptime today: min 30 min (1800 seconds = 0.5 hours)
    let uptimeSeconds = 0;
    const { data: dailyStat } = await client
      .from("daily_epoch_stats")
      .select("uptime_hours")
      .eq("user_id", userId)
      .eq("epoch", currentEpoch)
      .eq("day_number", currentDay)
      .maybeSingle();

    if (dailyStat && dailyStat.uptime_hours) {
      uptimeSeconds = Number(dailyStat.uptime_hours) * 3600;
    }

    if (uptimeSeconds < 1800) {
      // Also check node_telemetry sum as a fallback
      const { data: nodes } = await client
        .from("node_telemetry")
        .select("uptime_seconds")
        .eq("user_id", userId);

      const nodeUptime = (nodes || []).reduce(
        (sum: number, n: any) => sum + (Number(n.uptime_seconds) || 0),
        0
      );
      uptimeSeconds = Math.max(uptimeSeconds, nodeUptime);
    }

    const uptimeMinutes = Math.round(uptimeSeconds / 60);
    if (uptimeSeconds < 1800) {
      return NextResponse.json(
        {
          success: false,
          eligible: false,
          uptime_minutes: uptimeMinutes,
          required_minutes: 30,
          error: `Daily bonus requires at least 30 minutes of active node uptime today. Current: ${uptimeMinutes} mins.`,
        },
        { status: 400 }
      );
    }

    // Award +50 points
    const newTotal = (Number(profile.total_points) || 0) + 50;
    const streak = Number(profile.current_streak ?? profile.streak_days) || 1;

    let newRank = "Iron";
    if (newTotal >= 5000000) newRank = "Titan";
    else if (newTotal >= 1000000) newRank = "Conqueror";
    else if (newTotal >= 500000) newRank = "Diamond";
    else if (newTotal >= 250000) newRank = "Platinum";
    else if (newTotal >= 100000) newRank = "Gold";
    else if (newTotal >= 25000) newRank = "Silver";
    else if (newTotal >= 5000) newRank = "Bronze";

    await client
      .from("profiles")
      .update({
        total_points: newTotal,
        rank_name: newRank,
        last_daily_claim_date: todayDate,
        updated_at: new Date().toISOString(),
      })
      .eq("id", userId);

    // Also update today's daily_epoch_stats
    const { data: existingDaily } = await client
      .from("daily_epoch_stats")
      .select("total_points")
      .eq("user_id", userId)
      .eq("epoch", currentEpoch)
      .eq("day_number", currentDay)
      .maybeSingle();

    if (existingDaily) {
      await client
        .from("daily_epoch_stats")
        .update({
          total_points: (Number(existingDaily.total_points) || 0) + 50,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", userId)
        .eq("epoch", currentEpoch)
        .eq("day_number", currentDay);
    }

    return NextResponse.json({
      success: true,
      claimed_points: 50,
      new_total_points: newTotal,
      current_streak: streak,
      claim_date: todayDate,
      rank_name: newRank,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || "Failed to process daily claim." },
      { status: 500 }
    );
  }
}
