import { NextResponse } from "next/server";
import { verifyRequestUser } from "@/lib/auth";
import { userScopedClient } from "@/lib/supabase";

// GET /api/debug/db?token=<supabase access_token>
// Diagnostic: reports which tables exist and the exact error from a real write.
// Accepts the token via ?token= (debug only) or a Bearer header.
// DISABLED in production: returns 404 so this write-capable probe is not exposed.
export async function GET(req: Request) {
  if (process.env.NODE_ENV === "production") {
    return new NextResponse(null, { status: 404 });
  }

  const url = new URL(req.url);
  const qToken = url.searchParams.get("token");
  const authReq = qToken
    ? new Request(req.url, { headers: { Authorization: `Bearer ${qToken}` } })
    : req;

  const user = await verifyRequestUser(authReq);
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "No valid session. Pass ?token=<access_token> or call from a logged-in client." },
      { status: 401 }
    );
  }

  const client = userScopedClient(user.token);
  const out: Record<string, unknown> = { userId: user.userId, tables: {}, testWrite: null };

  for (const t of [
    "node_telemetry",
    "profiles",
    "referral_edges",
    "referral_earnings",
    "referrals",
    "daily_epoch_stats",
  ]) {
    const { count, error } = await client.from(t).select("*", { count: "exact", head: true });
    (out.tables as Record<string, unknown>)[t] = error ? `ERR: ${error.message}` : count;
  }

  const testId = `debug-${user.userId.slice(0, 8)}`;
  const { error: wErr } = await client.from("node_telemetry").upsert(
    {
      node_id: testId,
      device_id: testId,
      user_id: user.userId,
      is_connected: true,
      last_ping: new Date().toISOString(),
    },
    { onConflict: "node_id" }
  );
  out.testWrite = wErr ? `ERR: ${wErr.message}` : "OK";
  if (!wErr) {
    await client.from("node_telemetry").delete().eq("node_id", testId);
  }

  return NextResponse.json(out);
}