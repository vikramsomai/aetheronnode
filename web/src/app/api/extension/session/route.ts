import { NextResponse } from "next/server";
import { verifyRequestUser } from "@/lib/auth";
import { adminClient, statelessAnonClient } from "@/lib/supabaseAdmin";

export const dynamic = "force-dynamic";

// POST /api/extension/session
// Gives the browser extension its OWN Supabase session.
//
// Why: if the extension reuses the dashboard's refresh token, the two clients
// rotate the same token and Supabase's reuse detection can revoke the whole
// session, signing the user out everywhere. A separate session avoids that.
//
// Proof of identity, one of:
//   - Authorization: Bearer <dashboard access token>   (tab sync / auto sync)
//   - { "code": "AETH-XXXXX-XXXXX" }                    (one-time link code)
//
// Requires SUPABASE_SERVICE_ROLE_KEY on the server. Without it this returns 503
// and the extension falls back to the dashboard's session.

const attempts = new Map<string, { count: number; resetAt: number }>();
const MAX_CODE_ATTEMPTS_PER_MIN = 10;
type MintOutcome = { status: number; body: Record<string, unknown> };
const inFlightMints = new Map<string, Promise<MintOutcome>>();

function tooManyAttempts(req: Request): boolean {
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  const now = Date.now();
  const entry = attempts.get(ip);
  if (!entry || entry.resetAt < now) {
    attempts.set(ip, { count: 1, resetAt: now + 60_000 });
    if (attempts.size > 10_000) {
      for (const [k, v] of attempts) if (v.resetAt < now) attempts.delete(k);
    }
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_CODE_ATTEMPTS_PER_MIN;
}

const fail = (status: number, error: string, code?: string) =>
  NextResponse.json({ success: false, error, ...(code ? { code } : {}) }, { status });

export async function POST(req: Request) {
  const admin = adminClient();
  if (!admin) {
    return fail(503, "Extension sessions are not configured on this server.", "not_configured");
  }

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    // an empty body is fine when a Bearer token is sent
  }

  let userId: string | null = null;
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (code) {
    if (tooManyAttempts(req)) return fail(429, "Too many attempts. Wait a minute and try again.");
    const { data, error } = await admin.rpc("consume_extension_link_code", { p_code: code });
    if (error) return fail(503, "Could not check the link code. Try again.");
    userId = typeof data === "string" ? data : null;
    if (!userId) return fail(400, "This link code is wrong, used or expired. Create a new one.", "invalid_code");
  } else {
    const user = await verifyRequestUser(req);
    userId = user?.userId ?? null;
    if (!userId) return fail(401, "Sign in on the dashboard first.");
  }

  const runMint = async (): Promise<MintOutcome> => {
    try {
      const { data: userData, error: userErr } = await admin.auth.admin.getUserById(userId);
      const email = userData?.user?.email;
      if (userErr || !email) {
        return { status: 400, body: { success: false, error: "This account has no email address." } };
      }

      // Mint a brand-new session for the extension: create a sign-in link token
      // server-side (nothing is emailed) and redeem it immediately.
      const { data: link, error: linkErr } = await admin.auth.admin.generateLink({ type: "magiclink", email });
      const tokenHash = link?.properties?.hashed_token;
      if (linkErr || !tokenHash) {
        return { status: 503, body: { success: false, error: "Could not start an extension session." } };
      }

      const { data: verified, error: verifyErr } = await statelessAnonClient().auth.verifyOtp({
        type: "magiclink",
        token_hash: tokenHash,
      });
      const session = verified?.session;
      if (verifyErr || !session) {
        return { status: 503, body: { success: false, error: "Could not start an extension session." } };
      }

      const { data: profile } = await admin
        .from("profiles")
        .select("referral_code")
        .eq("id", userId)
        .maybeSingle();

      return {
        status: 200,
        body: {
          success: true,
          userId,
          userEmail: email,
          token: session.access_token,
          refreshToken: session.refresh_token,
          expiresAt: session.expires_at ?? 0,
          referralCode: profile?.referral_code ?? null,
        },
      };
    } catch {
      return { status: 503, body: { success: false, error: "Could not start an extension session." } };
    }
  };

  // Coalesce concurrent mints for the same user so parallel tab-syncs do not
  // overwrite each other's one-time magiclink token (403 otp_expired).
  let pending = inFlightMints.get(userId);
  if (!pending) {
    pending = runMint().finally(() => {
      inFlightMints.delete(userId);
    });
    inFlightMints.set(userId, pending);
  }

  const outcome = await pending;
  return NextResponse.json(outcome.body, {
    status: outcome.status,
    headers: { "Cache-Control": "no-store" },
  });
}
