import { NextResponse } from "next/server";
import { verifyRequestUser } from "@/lib/auth";
import { userScopedClient } from "@/lib/supabase";
import { adminClient } from "@/lib/supabaseAdmin";
import { isValidWalletAddress } from "@/lib/wallet";

// Generates the canonical referral code from a user id. Matches the signup
// trigger's format (AETH- + 12 hex chars) so web and DB agree.
function genReferralCode(userId: string): string {
  return `AETH-${userId.replace(/-/g, "").slice(0, 12).toUpperCase()}`;
}

// GET /api/profile
// Returns the authenticated user's persisted profile from Supabase `profiles`.
// Creates the row on first access if the signup trigger did not (e.g. users who
// registered before the trigger existed).
export async function GET(req: Request) {
  const user = await verifyRequestUser(req);
  if (!user) {
    return NextResponse.json(
      { success: false, error: "Unauthorized." },
      { status: 401 }
    );
  }

  const { userId, email, token } = user;

  try {
    const client = userScopedClient(token);
    const { data, error } = await client
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();

    if (error) throw error;
    if (data) {
      return NextResponse.json({ success: true, profile: data });
    }

    // No profile yet — create a baseline row via adminClient because direct
    // INSERT on public.profiles is revoked from authenticated.
    const admin = adminClient();
    if (!admin) throw new Error("Missing service role configuration for profile backfill.");

    const code = genReferralCode(userId);
    const { data: inserted, error: insErr } = await admin
      .from("profiles")
      .upsert(
        {
          id: userId,
          email: email || `${userId}@node.local`,
          referral_code: code,
        },
        { onConflict: "id" }
      )
      .select()
      .single();

    if (insErr) throw insErr;
    return NextResponse.json({ success: true, profile: inserted });
  } catch (e: any) {
    // If the profiles row cannot be created (e.g. the INSERT RLS policy has not
    // been applied yet), fall back to a synthesized profile so the UI still works.
    const fallback = {
      id: userId,
      email: email || `${userId}@node.local`,
      referral_code: genReferralCode(userId),
      total_points: 0,
      rank_name: "Iron",
      wallet_address: null,
      welcome_points: 0,
    };
    console.warn("Profile load fallback:", e?.message || e);
    return NextResponse.json({ success: true, profile: fallback, persisted: false });
  }
}

// PATCH /api/profile
// Updates editable profile fields (currently the payout wallet) for the
// authenticated user. RLS restricts writes to the user's own row.
export async function PATCH(req: Request) {
  const user = await verifyRequestUser(req);
  if (!user) {
    return NextResponse.json(
      { success: false, error: "Unauthorized." },
      { status: 401 }
    );
  }

  const { userId, token } = user;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { success: false, error: "Invalid JSON body." },
      { status: 400 }
    );
  }

  const updates: Record<string, any> = {
    updated_at: new Date().toISOString(),
  };
  if (typeof body.wallet_address === "string" || body.wallet_address === null) {
    // Reject malformed payout destinations. A non-null address must be a valid
    // EVM or Solana address; sandbox/testnet keys are also rejected server-side.
    if (body.wallet_address) {
      const addr = String(body.wallet_address);
      const chain = addr.startsWith("0x") ? "ethereum" : "solana";
      const looksSandbox = /^AETH/i.test(addr);
      if (looksSandbox || !isValidWalletAddress(chain, addr)) {
        return NextResponse.json(
          { success: false, error: "Invalid wallet address for the payout destination." },
          { status: 400 }
        );
      }
    }
    updates.wallet_address = body.wallet_address;
  }

  // Node preferences persisted as JSON (bandwidth cap, auto-sync toggle, etc.).
  if (body.settings && typeof body.settings === "object" && !Array.isArray(body.settings)) {
    updates.settings = body.settings;
  }

  try {
    const client = userScopedClient(token);
    const { data, error } = await client
      .from("profiles")
      .update(updates)
      .eq("id", userId)
      .select()
      .single();

    if (error) throw error;
    return NextResponse.json({ success: true, profile: data });
  } catch (e: any) {
    return NextResponse.json(
      { success: false, error: e?.message || "Failed to update profile." },
      { status: 500 }
    );
  }
}