// Server-only Supabase clients. Never import this from a "use client" file:
// it reads SUPABASE_SERVICE_ROLE_KEY, which must never reach the browser.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const noSession = { auth: { persistSession: false, autoRefreshToken: false } } as const;

/** Service-role client, or null when SUPABASE_SERVICE_ROLE_KEY is not configured. */
export function adminClient(): SupabaseClient | null {
  if (typeof window !== "undefined") {
    throw new Error("adminClient() must only be used on the server");
  }
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) return null;
  return createClient(SUPABASE_URL, SERVICE_ROLE_KEY, noSession);
}

/** A fresh anon client with no stored session (used to complete server-side sign-ins). */
export function statelessAnonClient(): SupabaseClient {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error("Missing Supabase configuration");
  }
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, noSession);
}
