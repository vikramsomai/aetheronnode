import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

// Server-side Supabase client bound to Next.js request/response cookies. Used by the
// /auth/callback route to exchange the PKCE OAuth code and persist the session
// cookies on the response. Reads the code verifier that the browser client stored.
export async function createServerSupabase() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error(
      "Missing Supabase configuration (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY)."
    );
  }
  const cookieStore = await cookies();
  const isProd = process.env.NODE_ENV === "production";
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(list) {
        try {
          list.forEach(({ name, value, options }) => {
            // In production the browser client scopes its PKCE + session cookies to
            // `.aetheronnode.com`. Mirror that here so the exchanged session is
            // written to the same parent-domain cookie and is shared across the apex
            // and app subdomains (and survives the redirect to /dashboard).
            cookieStore.set(
              name,
              value,
              isProd
                ? {
                    ...options,
                    domain: ".aetheronnode.com",
                    path: "/",
                    sameSite: "lax",
                    secure: true,
                  }
                : options
            );
          });
        } catch {
          // setAll can be invoked from a read-only Server Component context; the
          // session is still written on the route handler response in practice.
        }
      },
    },
  });
}