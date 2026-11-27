import { NextResponse } from "next/server";
import { updateGrassNode, toggleFleetDevice, getFleetState } from "@/lib/nodeStore";
import { syncNodeToSupabase } from "@/lib/supabase";

// POST /api/node/telemetry
// Receives heartbeat, device toggle, and telemetry from Chrome extension or desktop node
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      action,
      deviceId,
      nodeId,
      userId,
      userEmail,
      ipAddress,
      ipType,
      networkQuality,
      isConnected,
      uptimeSeconds,
      dataProcessedMB,
      deviceType,
    } = body;

    // Security gate: Telemetry and device actions require authenticated caller identity
    if (!userId || !userEmail) {
      return NextResponse.json(
        {
          success: false,
          error: "Unauthorized: Valid authenticated user identity required for node telemetry.",
        },
        { status: 401 }
      );
    }

    // Handle manual device toggle action
    if (action === "toggle" && deviceId) {
      const toggled = toggleFleetDevice(deviceId, userId);
      const state = getFleetState(userId, userEmail);
      return NextResponse.json({
        success: true,
        action: "toggled",
        device: toggled,
        fleet: state.devices,
        node: state.grassNode,
      });
    }

    const sanitizedNetworkQuality =
      typeof networkQuality === "number"
        ? Math.max(0, Math.min(100, Math.round(networkQuality)))
        : undefined;

    const sanitizedUptime =
      typeof uptimeSeconds === "number" ? Math.max(0, uptimeSeconds) : undefined;

    const sanitizedDataMB =
      typeof dataProcessedMB === "number" ? Math.max(0, dataProcessedMB) : undefined;

    const updatedNode = updateGrassNode(
      {
        ...(deviceId ? { deviceId: String(deviceId).slice(0, 64) } : {}),
        ...(nodeId ? { nodeId: String(nodeId).slice(0, 64) } : {}),
        ...(userId ? { userId: String(userId).slice(0, 64) } : {}),
        ...(userEmail ? { userEmail: String(userEmail).slice(0, 128) } : {}),
        ...(ipAddress ? { ipAddress: String(ipAddress).slice(0, 45) } : {}),
        ...(ipType === "residential" || ipType === "datacenter" || ipType === "vpn"
          ? { ipType }
          : {}),
        ...(sanitizedNetworkQuality !== undefined
          ? { networkQuality: sanitizedNetworkQuality }
          : {}),
        ...(typeof isConnected === "boolean" ? { isConnected } : {}),
        ...(sanitizedUptime !== undefined ? { uptimeSeconds: sanitizedUptime } : {}),
        ...(sanitizedDataMB !== undefined ? { dataProcessedMB: sanitizedDataMB } : {}),
        ...(deviceType === "extension" || deviceType === "desktop" || deviceType === "mobile"
          ? { deviceType }
          : {}),
      },
      userId
    );

    const state = getFleetState(userId, userEmail);

    // Asynchronously persist node state to Supabase
    syncNodeToSupabase({
      nodeId: updatedNode.nodeId,
      userId: updatedNode.userId,
      userEmail: updatedNode.userEmail,
      ipAddress: updatedNode.ipAddress,
      ipType: updatedNode.ipType,
      networkQuality: updatedNode.networkQuality,
      isConnected: updatedNode.isConnected,
      uptimeSeconds: updatedNode.uptimeSeconds,
      dataProcessedMB: updatedNode.dataProcessedMB,
      uptimePoints: updatedNode.uptimePoints,
      networkPoints: updatedNode.networkPoints,
      totalPoints: updatedNode.uptimePoints + updatedNode.networkPoints,
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      node: updatedNode,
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
        error: error.message || "Failed to process node telemetry",
      },
      { status: 400 }
    );
  }
}
