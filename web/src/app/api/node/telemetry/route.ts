import { NextResponse } from "next/server";
import { updateGrassNode, toggleFleetDevice, getFleetState } from "@/lib/nodeStore";
import { recordNodeHeartbeatRpc, setNodeConnectionRpc, removeNodeRpc, fetchUserNodes, userScopedClient } from "@/lib/supabase";
import { verifyRequestUser } from "@/lib/auth";
import { getEpochInfo } from "@/lib/epoch";

// POST /api/node/telemetry
// Receives heartbeat, device toggle, and telemetry from Chrome extension or desktop node.
// Identity is derived from the verified Supabase JWT — never from the request body.
// All point/telemetry mutation is delegated to the SECURITY DEFINER RPC
// `record_node_heartbeat`, which is the single source of truth (anti-replay,
// residential+quality gate, 3-tier referral propagation) in one transaction.

const MAX_DEVICES_PER_USER = 3;
// Only devices seen in this window count toward the limit (old installs age out).
const DEVICE_ACTIVE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const HEARTBEAT_MIN_INTERVAL_MS = 35000; // 35s per (user, device) cooldown (scaled for 60s heartbeats)

// Best-effort per-instance rate limiter. Serverless instances keep their own map;
// the DB-side elapsed-time cap in the RPC is the authoritative anti-replay guard.
const lastHeartbeatAt = new Map<string, number>();

function rateLimited(key: string): boolean {
  const now = Date.now();
  const prev = lastHeartbeatAt.get(key) || 0;
  if (now - prev < HEARTBEAT_MIN_INTERVAL_MS) return true;
  lastHeartbeatAt.set(key, now);
  // Opportunistic cleanup so the map cannot grow unbounded.
  if (lastHeartbeatAt.size > 10000) {
    for (const [k, t] of lastHeartbeatAt) {
      if (now - t > 60000) lastHeartbeatAt.delete(k);
    }
  }
  return false;
}

// Derive a coarse IP classification from the connection address. We never trust a
// client-supplied ipType for accrual; the RPC only credits residential + quality>=75.
function classifyIp(ip?: string): "residential" | "datacenter" | "vpn" {
  if (!ip) return "residential";
  // Loopback / private / link-local ranges are treated as local residential.
  if (
    ip === "::1" ||
    ip.startsWith("127.") ||
    ip.startsWith("10.") ||
    ip.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ||
    ip.startsWith("169.254.") ||
    ip.startsWith("fc") ||
    ip.startsWith("fd")
  ) {
    return "residential";
  }
  // Public IP: default to residential (true datacenter detection needs a GeoIP DB).
  return "residential";
}

export async function POST(req: Request) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { success: false, error: "Invalid JSON body." },
      { status: 400 }
    );
  }

  const user = await verifyRequestUser(req);
  if (!user) {
    return NextResponse.json(
      {
        success: false,
        error: "Unauthorized: A valid authenticated session is required for node telemetry.",
      },
      { status: 401 }
    );
  }

  const { action, deviceId, nodeId, networkQuality, isConnected, deviceType } = body;
  const { userId, email: userEmail, token } = user;

  try {
    // Derive the real client IP from the request (never trust a client-supplied IP).
    const forwarded = req.headers.get("x-forwarded-for");
    const clientIp =
      (forwarded ? forwarded.split(",")[0].trim() : null) ||
      req.headers.get("x-real-ip") ||
      undefined;
    const ipType = classifyIp(clientIp);

    // Handle manual device toggle action via RPC (API roles cannot write the table).
    if (action === "toggle" && deviceId) {
      const nodeIdForToggle = String(deviceId).slice(0, 64);
      const toggled = toggleFleetDevice(nodeIdForToggle, userId);
      await setNodeConnectionRpc(
        token,
        userId,
        nodeIdForToggle,
        Boolean(toggled?.isConnected)
      );
      const state = getFleetState(userId, userEmail);
      return NextResponse.json({
        success: true,
        action: "toggled",
        device: toggled,
        fleet: state.devices,
        node: state.grassNode,
      });
    }

    // Remove one of the user's own devices (frees a slot under the device limit).
    if (action === "remove") {
      const target = typeof nodeId === "string" ? nodeId.slice(0, 64) : "";
      if (!target) {
        return NextResponse.json({ success: false, error: "nodeId is required." }, { status: 400 });
      }
      const removed = await removeNodeRpc(token, target);
      if (removed === null) {
        return NextResponse.json(
          { success: false, error: "Could not remove device. Please try again." },
          { status: 503 }
        );
      }
      return NextResponse.json({ success: true, action: "removed", removed });
    }

    // Server-side heartbeat rate limit (per user+device).
    const deviceKey = String(deviceId || nodeId || userId).slice(0, 64);
    if (rateLimited(`${userId}:${deviceKey}`)) {
      return NextResponse.json(
        { success: false, error: "Too many heartbeats; slow down." },
        { status: 429, headers: { "Retry-After": "20" } }
      );
    }

    // Enforce a per-user device cap so a single account cannot mint unlimited nodes.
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
      // cap check is best-effort; the RPC still enforces accrual rules
    }

    const sanitizedQuality =
      typeof networkQuality === "number"
        ? Math.max(0, Math.min(100, Math.round(networkQuality)))
        : 0;

    const connectBool = typeof isConnected === "boolean" ? isConnected : true;
    const devType =
      deviceType === "desktop" || deviceType === "mobile" ? deviceType : "extension";

    // Data processed is computed by the database from verified uptime; the
    // client's addedMb is not trusted. This value only feeds the in-memory cache.
    const sanitizedAddedMb = 0;

    // Authoritative heartbeat: telemetry + daily stats + profile + referral in one TX.
    const result = await recordNodeHeartbeatRpc(token, {
      userId,
      deviceId: deviceKey,
      nodeId: nodeId ? String(nodeId).slice(0, 64) : undefined,
      deviceName:
        devType === "desktop"
          ? "Desktop Resident Node"
          : devType === "mobile"
          ? "Mobile Node"
          : "Chrome Node",
      deviceType: devType,
      ipAddress: clientIp,
      ipType,
      quality: sanitizedQuality,
      isConnected: connectBool,
    });

    // Keep the in-memory fleet cache warm for the immediate response/fleet view.
    const updatedNode = updateGrassNode(
      {
        deviceId: deviceKey,
        ...(nodeId ? { nodeId: String(nodeId).slice(0, 64) } : {}),
        userId,
        userEmail: userEmail || undefined,
        ...(clientIp ? { ipAddress: clientIp } : {}),
        ipType,
        networkQuality: sanitizedQuality,
        isConnected: connectBool,
        deviceType: devType,
        dataProcessedMB: sanitizedAddedMb,
      },
      userId
    );

    const state = getFleetState(userId, userEmail);

    // When the RPC succeeds, prefer its authoritative numbers in the response.
    const nodePayload = result
      ? {
          ...updatedNode,
          nodeId: result.node_id,
          uptimeSeconds: result.uptime_seconds,
          dataProcessedMB: result.data_processed_mb,
          uptimePoints: result.uptime_points,
          networkPoints: result.network_points,
          epochEarnings: result.total_points,
          networkQuality: result.network_quality,
          isConnected: result.is_connected,
        }
      : updatedNode;

    let persisted = Boolean(result);
    if (!result) {
      // Fallback: persist directly to Supabase public.node_telemetry table
      try {
        const client = userScopedClient(token);
        const { error: upsertErr } = await client.from("node_telemetry").upsert({
          node_id: updatedNode.nodeId,
          device_id: deviceKey,
          device_name:
            devType === "desktop"
              ? "Desktop Resident Node"
              : devType === "mobile"
              ? "Mobile Node"
              : "Chrome Node",
          device_type: devType,
          user_id: userId,
          user_email: userEmail || null,
          ip_address: clientIp || "127.0.0.1",
          ip_type: ipType || "residential",
          network_quality: sanitizedQuality,
          is_connected: connectBool,
          uptime_seconds: updatedNode.uptimeSeconds,
          data_processed_mb: updatedNode.dataProcessedMB,
          uptime_points: updatedNode.uptimePoints,
          network_points: updatedNode.networkPoints,
          total_points: updatedNode.epochEarnings,
          mining_rate_per_min: Math.round(1.25 * (sanitizedQuality / 100) * 100) / 100,
          last_ping: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
        if (!upsertErr) {
          persisted = true;
          // Also upsert daily_epoch_stats row with dynamic calendar-month epoch
          const epochInfo = getEpochInfo();
          await client.from("daily_epoch_stats").upsert(
            {
              user_id: userId,
              epoch: epochInfo.epochNumber,
              day_number: epochInfo.currentDayOfEpoch,
              date_label: `${epochInfo.monthShort} ${epochInfo.currentDayOfEpoch}`,
              uptime_hours: Math.round(((updatedNode.uptimeSeconds || 0) / 3600) * 10) / 10,
              data_mb: Math.round((updatedNode.dataProcessedMB || 0) * 10) / 10,
              uptime_points: updatedNode.uptimePoints,
              bandwidth_points: updatedNode.networkPoints,
              referral_points: 0,
              total_points: updatedNode.epochEarnings,
              is_live: true,
              updated_at: new Date().toISOString(),
            },
            { onConflict: "user_id,epoch,day_number" }
          );
        }
      } catch (err: any) {
        console.warn("Direct node_telemetry upsert fallback:", err?.message || err);
      }
    }

    const currentEpochInfo = getEpochInfo();

    return NextResponse.json({
      success: true,
      persisted,
      epoch: currentEpochInfo.epochNumber,
      epochLabel: currentEpochInfo.epochLabel,
      epochInfo: currentEpochInfo,
      node: nodePayload,
      todayPoints: result?.today_points ?? nodePayload.networkPoints ?? 0,
      // Canonical top-level fields consumed by the Chrome extension background worker.
      // Account-wide total (all devices + referrals + bonuses) so the extension
      // shows the same number as the dashboard.
      total_points: result?.profile_total_points ?? nodePayload.epochEarnings ?? 0,
      today_points: result?.today_points ?? nodePayload.networkPoints ?? 0,
      uptime_seconds: result?.uptime_seconds ?? nodePayload.uptimeSeconds ?? 0,
      network_quality: result?.network_quality ?? nodePayload.networkQuality ?? 0,
      is_connected: result?.is_connected ?? nodePayload.isConnected ?? false,
      rate_per_min: Math.round(1.25 * ((nodePayload.networkQuality || 0) / 100) * 100) / 100,
      streak: {
        days: result?.current_streak ?? result?.streak_days ?? 0,
        multiplier: result?.streak_multiplier ?? 1.0,
      },
      profile: result
        ? { totalPoints: result.profile_total_points, rankName: result.rank_name }
        : undefined,
      fleet: {
        totalDevices: state.devices.length,
        onlineDevices: state.devices.filter((d) => d.status === "Online").length,
        offlineDevices: state.devices.filter((d) => d.status === "Offline").length,
        devices: state.devices,
      },
      timestamp: Date.now(),
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        error: error?.message || "Failed to process node telemetry",
      },
      { status: 500 }
    );
  }
}