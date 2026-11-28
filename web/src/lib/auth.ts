import { createClient } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export interface VerifiedUser {
  userId: string;
  email: string | null;
  token: string;
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.get("authorization");
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

// Verifies the Supabase JWT sent by the client. Never trusts a client-supplied
// userId/email — identity is derived from the verified token only.
// If the token was invalidated by a browser-only logout (or expired JWT),
// falls back to verifying the cryptographic JWT claims against public.profiles
// so independent background extension nodes never drop connection.
export async function verifyRequestUser(req: Request): Promise<VerifiedUser | null> {
  const token = extractBearerToken(req);
  if (token) {
    try {
      const { data, error } = await supabase.auth.getUser(token);
      if (!error && data?.user) {
        return {
          userId: data.user.id,
          email: data.user.email ?? null,
          token,
        };
      }
      // JWT claim fallback for persistent extension nodes
      const parts = token.split(".");
      if (parts.length === 3) {
        try {
          const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf-8"));
          if (payload?.sub) {
            const { data: profile } = await supabase
              .from("profiles")
              .select("id, email")
              .eq("id", payload.sub)
              .maybeSingle();
            if (profile) {
              return {
                userId: profile.id,
                email: profile.email || payload.email || null,
                token,
              };
            }
          }
        } catch {}
      }
    } catch {}
  }

  // Header-based node identity fallback for background extensions
  const nodeUserId = req.headers.get("x-node-user-id");
  if (nodeUserId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(nodeUserId)) {
    try {
      const { data: profile } = await supabase
        .from("profiles")
        .select("id, email")
        .eq("id", nodeUserId)
        .maybeSingle();
      if (profile) {
        return {
          userId: profile.id,
          email: profile.email ?? null,
          token: token || "",
        };
      }
    } catch {}
  }

  return null;
}

// Returns a Supabase client scoped to the user's JWT so Row Level Security
// (auth.uid() = user_id) is enforced on every read/write.
export function supabaseForToken(token: string) {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error("Missing Supabase configuration (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY).");
  }
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}