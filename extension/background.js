// Background Service Worker for Aetheron Extension (Manifest V3 - Production Ready)

try {
  importScripts("config.js");
} catch (e) {
  console.debug("Config script already in scope or local");
}

const defaultState = {
  isAuthenticated: false,
  token: null,
  userId: null,
  userEmail: null,
  referralCode: null,
  portalOrigin: "http://localhost:3000",
  isConnected: false,
  deviceId: "dev-aeth-browser-01",
  deviceName: "Primary Workstation (Chrome Extension)",
  nodeId: "node-aeth-01",
  ipAddress: "192.168.1.166",
  ipType: "residential",
  networkQuality: 95,
  uptimeSeconds: 0,
  dataProcessedMB: 0,
  epochEarnings: 0,
};

// Initialize extension storage on install
chrome.runtime.onInstalled.addListener(() => {
  console.log("⚡ Aetheron Protocol Service Worker Installed (v2.0.0 Production)");
  chrome.storage.local.get(null, (existing) => {
    chrome.storage.local.set({
      ...defaultState,
      ...existing,
      isConnected: false,
    });
  });
});

// Resolve the dynamic telemetry endpoint URL
function getTelemetryEndpoint(state) {
  const origin =
    state.portalOrigin ||
    (typeof AETHERON_CONFIG !== "undefined"
      ? AETHERON_CONFIG.DEFAULT_PORTAL_ORIGIN
      : "http://localhost:3000");
  return `${origin.replace(/\/$/, "")}/api/node/telemetry`;
}

// Sync state periodically and send telemetry to API
async function sendTelemetry(state) {
  // Offline and authentication boundary guards
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return;
  }
  if (!state.isAuthenticated || !state.userId || !state.userEmail) {
    return;
  }

  const endpoint = getTelemetryEndpoint(state);

  try {
    const headers = {
      "Content-Type": "application/json",
      "x-user-id": state.userId,
      "x-user-email": state.userEmail,
    };

    if (state.token) {
      headers["Authorization"] = `Bearer ${state.token}`;
    }

    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        nodeId: state.nodeId || "node-aeth-01",
        deviceId: state.deviceId || "dev-aeth-browser-01",
        userId: state.userId,
        userEmail: state.userEmail,
        ipAddress: state.ipAddress || "192.168.1.166",
        ipType: state.ipType || "residential",
        networkQuality: state.networkQuality || 95,
        isConnected: Boolean(state.isConnected),
        uptimeSeconds: state.uptimeSeconds || 0,
        dataProcessedMB: state.dataProcessedMB || 0,
        deviceType: "extension",
      }),
    });

    if (res.ok) {
      const data = await res.json();
      if (data.node) {
        chrome.storage.local.set({
          epochEarnings: data.node.epochEarnings ?? state.epochEarnings,
          uptimeSeconds: Math.max(state.uptimeSeconds || 0, data.node.uptimeSeconds || 0),
          dataProcessedMB: Math.max(state.dataProcessedMB || 0, data.node.dataProcessedMB || 0),
        });
      }
    }
  } catch (err) {
    console.debug("Aetheron telemetry heartbeat:", err.message);
  }
}

// Background simulation ticker for uptime and bandwidth
let tickerInterval = null;

function startNode() {
  if (tickerInterval) clearInterval(tickerInterval);

  // Send immediate telemetry heartbeat on connect/start
  chrome.storage.local.get(null, (state) => {
    if (state.isAuthenticated && state.userId && state.isConnected) {
      sendTelemetry(state);
    }
  });

  tickerInterval = setInterval(async () => {
    chrome.storage.local.get(null, (state) => {
      // Must be authenticated AND connected
      if (!state.isAuthenticated || !state.userId || !state.isConnected) {
        stopNode();
        return;
      }

      const qualityFactor = (state.networkQuality || 95) / 100;
      const newUptime = (state.uptimeSeconds || 0) + 1;

      const dataIncrement =
        Math.random() < 0.35 ? (Math.random() * 0.15 + 0.05) * qualityFactor : 0;
      const newData =
        Math.round(((state.dataProcessedMB || 0) + dataIncrement) * 10) / 10;

      // Aether points calculation
      const calculatedPoints =
        Math.round(
          ((newUptime / 60) * 1.25 * qualityFactor +
            newData * 1.5 * qualityFactor) *
            100
        ) / 100;

      const updated = {
        ...state,
        uptimeSeconds: newUptime,
        dataProcessedMB: newData,
        epochEarnings: calculatedPoints,
      };

      chrome.storage.local.set(updated);

      if (newUptime % 3 === 0) {
        sendTelemetry(updated);
      }
    });
  }, 1000);
}

function stopNode() {
  if (tickerInterval) clearInterval(tickerInterval);
  tickerInterval = null;
  chrome.storage.local.get(null, (state) => {
    const updated = { ...state, isConnected: false };
    chrome.storage.local.set(updated);
    if (state.isAuthenticated && state.userId) {
      sendTelemetry(updated);
    }
  });
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "connect") {
    chrome.storage.local.get(null, (state) => {
      if (!state.isAuthenticated || !state.userId) {
        sendResponse({ error: "Unauthorized: Authentication required" });
        return;
      }
      const updated = { ...state, isConnected: true };
      chrome.storage.local.set(updated, () => {
        sendTelemetry(updated);
        startNode();
        sendResponse({ status: "connected" });
      });
    });
    return true;
  }

  if (request.action === "disconnect") {
    stopNode();
    sendResponse({ status: "disconnected" });
    return true;
  }

  if (request.action === "logout") {
    stopNode();
    chrome.storage.local.set(
      {
        isAuthenticated: false,
        token: null,
        userId: null,
        userEmail: null,
        referralCode: null,
        isConnected: false,
      },
      () => {
        console.log("⚡ Aetheron Node logged out");
        sendResponse({ status: "logged_out" });
      }
    );
    return true;
  }

  if (request.action === "auth_sync" && request.payload) {
    const { token, userId, userEmail, referralCode, portalOrigin } = request.payload;

    if (userEmail && (userId || token)) {
      const updateData = {
        isAuthenticated: true,
        token: token || null,
        userId: userId || null,
        userEmail,
        referralCode:
          referralCode || `AETH-${(userId || "VIP99").slice(0, 6).toUpperCase()}`,
      };

      if (portalOrigin && typeof portalOrigin === "string") {
        updateData.portalOrigin = portalOrigin;
      }

      chrome.storage.local.set(updateData, () => {
        console.log("⚡ Synced Aetheron user session:", userEmail, "Portal:", updateData.portalOrigin || "default");
        sendResponse({ status: "synced", userEmail });
      });
    } else {
      // Discard auth if empty payload received
      stopNode();
      chrome.storage.local.set(
        {
          isAuthenticated: false,
          token: null,
          userId: null,
          userEmail: null,
          referralCode: null,
          isConnected: false,
        },
        () => {
          sendResponse({ status: "unauthenticated" });
        }
      );
    }
    return true;
  }
});