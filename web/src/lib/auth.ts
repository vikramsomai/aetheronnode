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

// Verifies the Supabase JWT sent by the client with Supabase Auth. Identity is
// derived from a verified token only — never from unverified JWT claims or a
// client-supplied header. Extensions refresh expired tokens and retry on 401.
export async function verifyRequestUser(req: Request): Promise<VerifiedUser | null> {
  const token = extractBearerToken(req);
  if (!token) return null;
  try {
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) return null;
    return {
      userId: data.user.id,
      email: data.user.email ?? null,
      token,
    };
  } catch {
    return null;
  }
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