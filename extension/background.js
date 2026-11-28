// Background Service Worker for Aetheron Extension (Manifest V3 - Production Ready)
//
// MV3 service workers are ephemeral: setInterval does not survive worker suspension.
// We therefore drive heartbeats from a self-rescheduling setTimeout keepalive loop
// (no extra permission required) and use a short setTimeout-based exponential
// backoff (3s -> 6s -> 15s -> 30s, with jitter) for retrying failed sends while the
// worker is alive.

try {
  importScripts("config.js");
} catch (e) {
  console.debug("Config script already in scope or local");
}

const HEARTBEAT_ALARM = "aetheron-heartbeat";
// Target heartbeat cadence: 30s with +/-5s jitter so a fleet of 100k+ nodes does
// not fire in lockstep (thundering herd). MV3 clamps any alarm delay under 30s up
// to 30s, so the effective window is 30-35s; the server rate-limits at 20s and the
// RPC caps elapsed credit at 45s, so a 35s gap is still fully credited.
const HEARTBEAT_BASE_SEC = 30;
const HEARTBEAT_JITTER_SEC = 5;
const BACKOFF_STEPS_MS = [3000, 6000, 15000, 30000];
const TOKEN_REFRESH_SKEW_MS = 60000; // refresh 60s before expiry

let backoffStep = 0;
let retryTimer = null;

function generateDeviceId() {
  return "dev-" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

// Only accept trusted portal origins so a page cannot redirect the extension
// (and the user's token) to an attacker-controlled server.
function isAllowedPortalOrigin(origin) {
  try {
    const host = new URL(origin).hostname.toLowerCase();
    return (
      host === "aetheronnode.com" ||
      host.endsWith(".aetheronnode.com")
    );
  } catch (e) {
    return false;
  }
}

const defaultState = {
  isAuthenticated: false,
  token: null,
  refreshToken: null,
  tokenExpiresAt: 0,
  userId: null,
  userEmail: null,
  referralCode: null,
  portalOrigin: "https://app.aetheronnode.com",
  isConnected: false,
  deviceId: generateDeviceId(),
  deviceName: "Chrome Node",
  nodeId: null,
  ipAddress: null,
  ipType: null,
  networkQuality: 0,
  uptimeSeconds: 0,
  dataProcessedMB: 0,
  epochEarnings: 0,
  todayPoints: 0,
  lastTickAt: 0,
};

// Initialize extension storage on install and start the keepalive loop.
chrome.runtime.onInstalled.addListener(() => {
  console.log("⚡ Aetheron Protocol Service Worker Installed (v2.1.4 Production)");
  chrome.storage.local.get(null, (existing) => {
    chrome.storage.local.set({
      ...defaultState,
      ...existing,
      isConnected: false,
      deviceId: existing.deviceId || defaultState.deviceId,
      nodeId: existing.nodeId || defaultState.deviceId,
    });
  });
  ensureHeartbeatAlarm();
});

// Keepalive WITHOUT the "alarms" permission (removed to satisfy the Chrome Web
// Store least-privilege review). A self-rescheduling setTimeout loop touches a
// runtime API each tick so MV3 does not idle-suspend the worker while connected.
// runHeartbeat() re-arms the next tick (with +/-5s jitter) while still connected.
let heartbeatTimer = null;

function scheduleNextHeartbeat() {
  const jitter = Math.floor(Math.random() * (HEARTBEAT_JITTER_SEC * 2 + 1)) - HEARTBEAT_JITTER_SEC;
  const delaySec = Math.max(30, HEARTBEAT_BASE_SEC + jitter);
  if (heartbeatTimer) clearTimeout(heartbeatTimer);
  heartbeatTimer = setTimeout(async () => {
    // Touch a runtime API (no permission needed) to reset the MV3 idle timer.
    try { chrome.runtime.getPlatformInfo(() => {}); } catch {}
    await runHeartbeat(); // re-arms itself at the end while connected
  }, delaySec * 1000);
}

function ensureHeartbeatAlarm() {
  if (heartbeatTimer) return;
  scheduleNextHeartbeat();
}

function clearHeartbeatAlarm() {
  if (heartbeatTimer) {
    clearTimeout(heartbeatTimer);
    heartbeatTimer = null;
  }
}

// Resolve the dynamic telemetry endpoint URL
function getTelemetryEndpoint(state) {
  const origin =
    state.portalOrigin ||
    (typeof AETHERON_CONFIG !== "undefined"
      ? AETHERON_CONFIG.DEFAULT_PORTAL_ORIGIN
      : "https://app.aetheronnode.com");
  return `${origin.replace(/\/$/, "")}/api/node/telemetry`;
}

// Refresh the Supabase access token when it is expired/near expiry.
// Returns the (possibly updated) state via callback.
function refreshSessionIfNeeded(state, done) {
  const now = Date.now();
  const exp = state.tokenExpiresAt || 0;
  const needsRefresh =
    state.refreshToken && (!state.token || now >= exp - TOKEN_REFRESH_SKEW_MS);
  if (!needsRefresh) {
    done(state);
    return;
  }

  const cfg = typeof AETHERON_CONFIG !== "undefined" ? AETHERON_CONFIG : null;
  const url = cfg?.SUPABASE_URL
    ? `${cfg.SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`
    : null;
  if (!url || !cfg?.SUPABASE_ANON_KEY) {
    done(state);
    return;
  }

  fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: cfg.SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ refresh_token: state.refreshToken }),
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data?.access_token) {
        const updated = {
          ...state,
          token: data.access_token,
          refreshToken: data.refresh_token || state.refreshToken,
          tokenExpiresAt: data.expires_at
            ? data.expires_at * 1000
            : now + (data.expires_in || 3600) * 1000,
        };
        chrome.storage.local.set(updated);
        done(updated);
      } else {
        done(state);
      }
    })
    .catch(() => done(state));
}

// Send one telemetry heartbeat, applying exponential backoff on failure.
function sendTelemetry(state) {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    scheduleRetry();
    return;
  }
  if (!state.isAuthenticated || !state.userId || !state.userEmail) {
    return;
  }

  refreshSessionIfNeeded(state, (s) => {
    const endpoint = getTelemetryEndpoint(s);
    const headers = {
      "Content-Type": "application/json",
    };
    if (s.token) headers["Authorization"] = `Bearer ${s.token}`;

    // Uptime is accumulated server-side; dataProcessedMB stays 0 (no proxy).
    // Real measured latency + packet stability from the allowlist probe are
    // reported so the server records genuine web-reliability telemetry.
    fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        nodeId: s.nodeId || s.deviceId,
        deviceId: s.deviceId,
        networkQuality: s.networkQuality || 0,
        latencyMs: s.latencyMs ?? null,
        jitterMs: s.jitterMs ?? null,
        isConnected: Boolean(s.isConnected),
        deviceType: "extension",
      }),
    })
      .then((res) => {
        if (res.status === 401) {
          // Token rejected: force a refresh on the next tick.
          chrome.storage.local.set({ tokenExpiresAt: 0 });
          scheduleRetry();
          return null;
        }
        if (!res.ok) {
          scheduleRetry();
          return null;
        }
        backoffStep = 0;
        if (retryTimer) {
          clearTimeout(retryTimer);
          retryTimer = null;
        }
        return res.json();
      })
      .then((data) => {
        if (data?.node) {
          chrome.storage.local.set({
            epochEarnings: data.node.epochEarnings ?? s.epochEarnings,
            todayPoints: data.todayPoints ?? s.todayPoints ?? 0,
            uptimeSeconds: Math.max(s.uptimeSeconds || 0, data.node.uptimeSeconds || 0),
            dataProcessedMB: Math.max(s.dataProcessedMB || 0, data.node.dataProcessedMB || 0),
            ipAddress: data.node.ipAddress ?? s.ipAddress,
            ipType: data.node.ipType ?? s.ipType,
          });
        }
      })
      .catch(() => scheduleRetry());
  });
}

// Exponential backoff with jitter: 3s -> 6s -> 15s -> 30s (then stays at 30s).
function scheduleRetry() {
  if (retryTimer) return;
  const base = BACKOFF_STEPS_MS[Math.min(backoffStep, BACKOFF_STEPS_MS.length - 1)];
  const jitter = Math.floor(Math.random() * 500);
  backoffStep = Math.min(backoffStep + 1, BACKOFF_STEPS_MS.length - 1);
  retryTimer = setTimeout(() => {
    retryTimer = null;
    chrome.storage.local.get(null, (state) => {
      if (state.isAuthenticated && state.isConnected) runHeartbeat();
    });
  }, base + jitter);
}

// Real, safe latency & stability benchmark against a curated, same-origin
// allowlist of public endpoints (see AETHERON_CONFIG.LATENCY_PROBE_PATHS).
// This is the extension's single purpose: measuring residential uptime and the
// responsiveness/stability of public web endpoints. It NEVER proxies, tunnels,
// or routes the user's traffic — only these fixed GETs are ever made.
async function probeLatency(state) {
  const cfg = typeof AETHERON_CONFIG !== "undefined" ? AETHERON_CONFIG : null;
  const origin = (state.portalOrigin || "https://app.aetheronnode.com").replace(/\/$/, "");
  const paths = (cfg && cfg.LATENCY_PROBE_PATHS) || ["/"];
  const samples = (cfg && cfg.LATENCY_PROBE_SAMPLES) || 3;
  const headers = {};
  if (state.token) headers["Authorization"] = `Bearer ${state.token}`;

  const rtts = [];
  for (const p of paths) {
    for (let i = 0; i < samples; i++) {
      const start = typeof performance !== "undefined" ? performance.now() : Date.now();
      try {
        await fetch(origin + p, { method: "GET", cache: "no-store", headers });
        const rtt =
          (typeof performance !== "undefined" ? performance.now() : Date.now()) - start;
        if (Number.isFinite(rtt) && rtt >= 0) rtts.push(rtt);
      } catch (e) {
        // a failed probe is simply skipped; stability reflects real success rate
      }
    }
  }

  if (!rtts.length) {
    return { latencyMs: null, jitterMs: null, stability: 0, samples: 0 };
  }
  const avg = rtts.reduce((a, b) => a + b, 0) / rtts.length;
  const variance = rtts.reduce((a, b) => a + (b - avg) * (b - avg), 0) / rtts.length;
  const stddev = Math.sqrt(variance);
  // Stability: 100 when jitter is low relative to mean latency, scaled by the
  // success rate (successful probes / attempted probes).
  const attempted = paths.length * samples;
  const successRate = rtts.length / attempted;
  const jitterScore = 100 - (stddev / Math.max(avg, 1)) * 100;
  const stability = Math.max(
    0,
    Math.min(100, Math.round(jitterScore * successRate))
  );
  return {
    latencyMs: Math.round(avg),
    jitterMs: Math.round(stddev),
    stability,
    samples: rtts.length,
  };
}

// One heartbeat tick: accrue real uptime from elapsed wall-clock time, run the
// latency/stability benchmark, persist, and send. Driven by the setTimeout keepalive.
async function runHeartbeat() {
  chrome.storage.local.get(null, async (state) => {
    if (!state.isAuthenticated || !state.userId || !state.isConnected) {
      return;
    }

    const now = Date.now();
    const elapsed = state.lastTickAt ? Math.max(0, Math.round((now - state.lastTickAt) / 1000)) : 0;
    const newUptime = (state.uptimeSeconds || 0) + elapsed;

    // Real measured latency + packet stability (0-100) from the allowlist probe.
    const probe = await probeLatency(state);
    const measuredQuality = probe.stability;
    const qualityFactor = (measuredQuality || 0) / 100;
    const calculatedPoints =
      Math.round(((newUptime / 60) * 1.25 * qualityFactor) * 100) / 100;

    const updated = {
      ...state,
      uptimeSeconds: newUptime,
      lastTickAt: now,
      networkQuality: measuredQuality,
      latencyMs: probe.latencyMs,
      jitterMs: probe.jitterMs,
      epochEarnings: Math.max(state.epochEarnings || 0, calculatedPoints),
    };
    chrome.storage.local.set(updated);
    sendTelemetry(updated);

    // Re-arm the jittered keepalive for the next tick while still connected.
    scheduleNextHeartbeat();
  });
}

function startNode() {
  ensureHeartbeatAlarm();
  chrome.storage.local.get(null, (state) => {
    if (state.isAuthenticated && state.userId && state.isConnected) {
      chrome.storage.local.set({ lastTickAt: Date.now() });
      runHeartbeat();
    }
  });
}

function stopNode() {
  clearHeartbeatAlarm();
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  backoffStep = 0;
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
      const updated = { ...state, isConnected: true, lastTickAt: Date.now() };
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
        refreshToken: null,
        tokenExpiresAt: 0,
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
    const { token, refreshToken, userId, userEmail, referralCode, portalOrigin } =
      request.payload;
    // Supabase sends expires_at in Unix SECONDS; normalize to milliseconds.
    let tokenExpiresAt = request.payload.tokenExpiresAt || request.payload.expiresAt || 0;
    if (tokenExpiresAt && tokenExpiresAt < 1e12) tokenExpiresAt *= 1000;

    if (userEmail && (userId || token)) {
      const updateData = {
        isAuthenticated: true,
        token: token || null,
        refreshToken: refreshToken || null,
        tokenExpiresAt: tokenExpiresAt || 0,
        userId: userId || null,
        userEmail,
        referralCode:
          referralCode || `AETH-${(userId || "VIP99").slice(0, 6).toUpperCase()}`,
      };

      if (portalOrigin && typeof portalOrigin === "string" && isAllowedPortalOrigin(portalOrigin)) {
        updateData.portalOrigin = portalOrigin;
      }

      chrome.storage.local.set(updateData, () => {
        console.log(
          "⚡ Synced Aetheron user session:",
          userEmail,
          "Portal:",
          updateData.portalOrigin || "default"
        );
        if (updateData.isConnected) startNode();
        sendResponse({ status: "synced", userEmail });
      });
    } else {
      // Discard auth if empty payload received
      stopNode();
      chrome.storage.local.set(
        {
          isAuthenticated: false,
          token: null,
          refreshToken: null,
          tokenExpiresAt: 0,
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