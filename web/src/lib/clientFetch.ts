"use client";

import { supabase } from "@/lib/supabase";

// fetch() wrapper that attaches the current Supabase session's access token as a
// Bearer header, so the API routes can verify identity server-side.
export async function authedFetch(input: string, init: RequestInit = {}) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const headers = new Headers(init.headers || {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  headers.set("Content-Type", headers.get("Content-Type") || "application/json");
  // Dashboard/status reads must always be live — never a cached snapshot that could
  // overwrite newer points with a stale value.
  return fetch(input, { cache: "no-store", ...init, headers });
}