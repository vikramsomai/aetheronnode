import { NextResponse } from "next/server";
import { recordNodeHeartbeatRpc, setNodeConnectionRpc, removeNodeRpc, fetchUserNodes } from "@/lib/supabase";
import { verifyRequestUser } from "@/lib/auth";
import { getEpochInfo } from "@/lib/epoch";

// POST /api/node/telemetry
// Heartbeats, device toggles and device removal from the extension and the
// dashboard. Identity comes from the verified Supabase JWT, never the body.
// The database (record_node_heartbeat) is the only source of truth: it credits
// time, classifies the IP, applies every limit and multiplier, and throttles
// repeat heartbeats across all server instances. This route never invents
// numbers when the database is unavailable; it returns an error and the
// extension retries.

const MAX_DEVICES_PER_USER = 3;
// Only devices seen in this window count toward the limit (old installs age out).
const DEVICE_ACTIVE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const HEARTBEAT_MIN_INTERVAL_MS = 35000;

// Cheap per-instance shield in front of the database. The real, cross-instance
// throttle is inside record_node_heartbeat (20s per node).
const lastHeartbeatAt = new Map<string, number>();
function rateLimited(key: string): boolean {
  const now = Date.now();
  const prev = lastHeartbeatAt.get(key) || 0;
  if (now - prev < HEARTBEAT_MIN_INTERVAL_MS) return true;
  lastHeartbeatAt.set(key, now);
  if (lastHeartbeatAt.size > 10000) {
    for (const [k, t] of lastHeartbeatAt) {
      if (now - t > 60000) lastHeartbeatAt.delete(k);
    }
  }
  return false;
}

const deviceNameFor = (type: string) =>
  type === "desktop" ? "Desktop Resident Node" : type === "mobile" ? "Mobile Node" : "Chrome Node";

export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON body." }, { status: 400 });
  }

  const user = await verifyRequestUser(req);
  if (!user) {
    return NextResponse.json(
      { success: false, error: "Unauthorized: A valid authenticated session is required for node telemetry." },
      { status: 401 }
    );
  }

  const { action, deviceId, nodeId, networkQuality, isConnected, deviceType } = body;
  const { userId, token } = user;

  // Pause / resume one of the user's devices. The caller says which state it
  // wants; the database only changes the user's own node.
  if (action === "toggle") {
    const target = String(nodeId || deviceId || "").slice(0, 64);
    if (!target || typeof isConnected !== "boolean") {
      return NextResponse.json(
        { success: false, error: "nodeId and isConnected (boolean) are required." },
        { status: 400 }
      );
    }
    const ok = await setNodeConnectionRpc(token, userId, target, isConnected);
    if (!ok) {
      return NextResponse.json({ success: false, error: "Could not update the device. Try again." }, { status: 503 });
    }
    return NextResponse.json({ success: true, action: "toggled", nodeId: target, isConnected });
  }

  // Remove one of the user's own devices (frees a slot under the device limit).
  if (action === "remove") {
    const target = typeof nodeId === "string" ? nodeId.slice(0, 64) : "";
    if (!target) {
      return NextResponse.json({ success: false, error: "nodeId is required." }, { status: 400 });
    }
    const removed = await removeNodeRpc(token, target);
    if (removed === null) {
      return NextResponse.json({ success: false, error: "Could not remove device. Please try again." }, { status: 503 });
    }
    return NextResponse.json({ success: true, action: "removed", removed });
  }

  // ---- Heartbeat ----
  const deviceKey = String(deviceId || nodeId || userId).slice(0, 64);
  if (rateLimited(`${userId}:${deviceKey}`)) {
    return NextResponse.json(
      { success: false, error: "Too many heartbeats; slow down." },
      { status: 429, headers: { "Retry-After": "20" } }
    );
  }

  // Friendly early answer for a 4th device (the database enforces it too).
  try {
    const rows = await fetchUserNodes(token);
    const known = new Set((rows || []).map((r: any) => r.device_id));
    const activeCount = (rows || []).filter(
      (r: any) => r.last_ping && Date.now() - new Date(r.last_ping).getTime() < DEVICE_ACTIVE_WINDOW_MS
    ).length;
    if (!known.has(deviceKey) && activeCount >= MAX_DEVICES_PER_USER) {
      return NextResponse.json(
        {
          success: false,
          error: `Device limit reached (max ${MAX_DEVICES_PER_USER} active per account). Remove an old device from the dashboard.`,
        },
        { status: 403 }
      );
    }
  } catch {
    // best-effort; the database enforces the limit
  }

  // The client IP comes from the platform's proxy header, never the body.
  const forwarded = req.headers.get("x-forwarded-for");
  const clientIp = (forwarded ? forwarded.split(",")[0].trim() : null) || req.headers.get("x-real-ip") || undefined;
  const quality =
    typeof networkQuality === "number" ? Math.max(0, Math.min(100, Math.round(networkQuality))) : 0;
  const connected = typeof isConnected === "boolean" ? isConnected : true;
  const devType = deviceType === "desktop" || deviceType === "mobile" ? deviceType : "extension";

  const { data: result, error } = await recordNodeHeartbeatRpc(token, {
    userId,
    deviceId: deviceKey,
    nodeId: nodeId ? String(nodeId).slice(0, 64) : undefined,
    deviceName: deviceNameFor(devType),
    deviceType: devType,
    ipAddress: clientIp,
    quality,
    isConnected: connected,
  });

  if (!result) {
    const msg = error || "";
    if (/device limit/i.test(msg)) {
      return NextResponse.json(
        {
          success: false,
          error: `Device limit reached (max ${MAX_DEVICES_PER_USER} active per account). Remove an old device from the dashboard.`,
        },
        { status: 403 }
      );
    }
    if (/another account/i.test(msg)) {
      return NextResponse.json(
        { success: false, error: "This device ID belongs to another account." },
        { status: 409 }
      );
    }
    // Database unavailable: report it instead of inventing numbers.
    return NextResponse.json(
      { success: false, persisted: false, error: "Telemetry is temporarily unavailable. Retrying." },
      { status: 503, headers: { "Retry-After": "15" } }
    );
  }

  const epoch = getEpochInfo();
  const ratePerMin = result.is_connected
    ? Math.round(
        1.25 *
          Math.max(0.25, Math.min(1, (result.network_quality || 0) / 100)) *
          (result.streak_multiplier ?? 1) *
          (result.pioneer_multiplier ?? 1) *
          100
      ) / 100
    : 0;

  return NextResponse.json({
    success: true,
    persisted: true,
    throttled: Boolean(result.throttled),
    epoch: epoch.epochNumber,
    season: epoch.seasonNumber,
    epochLabel: epoch.epochLabel,
    node: {
      nodeId: result.node_id,
      deviceId: deviceKey,
      deviceType: devType,
      ipAddress: clientIp,
      ipType: result.ip_type ?? null,
      uptimeSeconds: result.uptime_seconds,
      dataProcessedMB: result.data_processed_mb,
      uptimePoints: result.uptime_points,
      networkPoints: result.network_points,
      epochEarnings: result.total_points,
      networkQuality: result.network_quality,
      isConnected: result.is_connected,
      miningRatePerMin: ratePerMin,
    },
    todayPoints: result.today_points ?? 0,
    // Canonical top-level fields read by the extension. total_points is the
    // account-wide total so the extension matches the dashboard.
    total_points: result.profile_total_points ?? 0,
    today_points: result.today_points ?? 0,
    uptime_seconds: result.uptime_seconds ?? 0,
    network_quality: result.network_quality ?? 0,
    is_connected: result.is_connected ?? false,
    rate_per_min: ratePerMin,
    streak: {
      days: result.current_streak ?? result.streak_days ?? 0,
      multiplier: result.streak_multiplier ?? 1.0,
    },
    pioneer: { multiplier: result.pioneer_multiplier ?? 1.0 },
    ipLimited: Boolean(result.ip_limited),
    profile: { totalPoints: result.profile_total_points, rankName: result.rank_name },
    timestamp: Date.now(),
  });
}
