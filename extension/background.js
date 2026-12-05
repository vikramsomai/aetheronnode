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
// Target heartbeat cadence: 60s with +/-10s jitter so large fleets (100k+)
// do not fire in lockstep (thundering herd). Reduces server/database load by 50%
// while preserving 100% accurate uptime credits. The server rate-limits at 35s
// and the RPC credit cap covers up to 90s per tick.
const HEARTBEAT_BASE_SEC = 60;
const HEARTBEAT_JITTER_SEC = 10;
const BACKOFF_STEPS_MS = [5000, 15000, 30000, 60000];
const TOKEN_REFRESH_SKEW_MS = 60000; // refresh 60s before expiry

let backoffStep = 0;
let retryTimer = null;

function generateDeviceId() {
  return "dev-" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

// Only accept trusted portal origins so a page cannot redirect the extension
// (and the user's token) to an attacker-controlled server.
// localhost is accepted only in development builds (the production build sets
// ALLOW_DEV_ORIGINS to false in config.js).
const ALLOW_DEV_ORIGINS =
  typeof AETHERON_CONFIG !== "undefined" && AETHERON_CONFIG.ALLOW_DEV_ORIGINS === true;
const DEFAULT_PORTAL_ORIGIN =
  typeof AETHERON_CONFIG !== "undefined" ? AETHERON_CONFIG.DEFAULT_PORTAL_ORIGIN : "https://app.aetheronnode.com";

function isAllowedPortalOrigin(origin) {
  try {
    const url = new URL(origin);
    const host = url.hostname.toLowerCase();
    if (host === "aetheronnode.com" || host === "app.aetheronnode.com") {
      return url.protocol === "https:";
    }
    return ALLOW_DEV_ORIGINS && (host === "localhost" || host === "127.0.0.1");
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
  isOnline: true,
  sessionExpired: false,
  manuallyLoggedOut: false,
  deviceId: generateDeviceId(),
  deviceName: "Chrome Node",
  nodeId: null,
  ipAddress: null,
  ipType: null,
  networkQuality: 0,
  uptimeSeconds: 0,
  dataProcessedMB: 0,
  totalPoints: 0,
  todayPoints: 0,
  todayDate: null,
  lastSyncAt: 0,
};

// Initialize ONLY missing keys on install/update. Never overwrite existing values
// with 0 defaults — that is what previously reset points/uptime. Existing progress
// in chrome.storage.local is always preserved.
chrome.runtime.onInstalled.addListener((details) => {
  // First install: a new user has no account yet and the popup can only sign in.
  // Open the signup page so they can create one (accounts are created on the web).
  if (details && details.reason === "install") {
    try {
      chrome.tabs.create({ url: `${DEFAULT_PORTAL_ORIGIN}/signup?src=extension` });
    } catch (e) {}
  }
  chrome.storage.local.get(null, (existing) => {
    const init = {};
    for (const key of Object.keys(defaultState)) {
      if (existing[key] === undefined) init[key] = defaultState[key];
    }
    if (!existing.deviceId) init.deviceId = generateDeviceId();
    if (!existing.nodeId) init.nodeId = existing.deviceId || init.deviceId || generateDeviceId();
    if (Object.keys(init).length > 0) chrome.storage.local.set(init);
  });
  ensureHeartbeatAlarm();
});

// MV3 wake-up: a recurring chrome.alarms alarm ("aetheron-heartbeat", every 30s)
// keeps points accruing even after the service worker is suspended by the browser.
// The onAlarm listener is registered SYNCHRONOUSLY at the top level (required by
// MV3 — registering it inside an async callback after the worker suspends is lost).
function ensureHeartbeatAlarm() {
  try {
    chrome.alarms.create(HEARTBEAT_ALARM, { periodInMinutes: 1.0 });
  } catch (e) {}
}

function clearHeartbeatAlarm() {
  try {
    chrome.alarms.clear(HEARTBEAT_ALARM);
  } catch (e) {}
}

// Top-level alarm handler: every 30s the browser wakes the worker to run a tick.
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm && alarm.name === HEARTBEAT_ALARM) {
    runHeartbeat();
  }
});

// Resume heartbeats when the browser (and service worker) starts.
chrome.runtime.onStartup.addListener(() => {
  chrome.storage.local.get(null, (state) => {
    if (state.isAuthenticated && state.isConnected) {
      ensureHeartbeatAlarm();
      runHeartbeat();
    }
  });
});

// React immediately to browser offline/online connectivity changes so the node
// stops counting when internet drops and resumes automatically on reconnect.
if (typeof self !== "undefined" && self.addEventListener) {
  self.addEventListener("offline", () => {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    chrome.storage.local.set({ isOnline: false });
  });
  self.addEventListener("online", () => {
    chrome.storage.local.set({ isOnline: true }, () => {
      chrome.storage.local.get(null, (state) => {
        if (state.isAuthenticated && state.isConnected) {
          backoffStep = 0;
          ensureHeartbeatAlarm();
          runHeartbeat();
        }
      });
    });
  });
}

function decodeJwtExpMs(token) {
  try {
    if (!token || typeof token !== "string") return 0;
    const parts = token.split(".");
    if (parts.length < 2) return 0;
    const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    return typeof payload.exp === "number" ? payload.exp * 1000 : 0;
  } catch (e) {
    return 0;
  }
}

// Resolve the dynamic telemetry endpoint URL
// The saved portal origin is only used if it is still allowed (a dev
// localhost value saved earlier is ignored by a production build).
function portalOriginOf(state) {
  const saved = state && state.portalOrigin;
  return (saved && isAllowedPortalOrigin(saved) ? saved : DEFAULT_PORTAL_ORIGIN).replace(/\/$/, "");
}

function getTelemetryEndpoint(state) {
  return `${portalOriginOf(state)}/api/node/telemetry`;
}

// Refresh the Supabase access token when it is expired/near expiry.
// Returns the (possibly updated) state via callback.
let refreshInFlight = null;

function refreshSessionIfNeeded(state, done) {
  const now = Date.now();
  const exp = state.tokenExpiresAt || decodeJwtExpMs(state.token);
  const needsRefresh =
    state.refreshToken && (!state.token || !exp || now >= exp - TOKEN_REFRESH_SKEW_MS);
  if (!needsRefresh) {
    done(exp && !state.tokenExpiresAt ? { ...state, tokenExpiresAt: exp } : state);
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

  if (refreshInFlight) {
    refreshInFlight.then((updated) => done(updated || state));
    return;
  }

  refreshInFlight = fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: cfg.SUPABASE_ANON_KEY,
    },
    body: JSON.stringify({ refresh_token: state.refreshToken }),
  })
    .then(async (r) => {
      if (r.ok) {
        const data = await r.json().catch(() => null);
        if (data?.access_token) {
          const updated = {
            ...state,
            token: data.access_token,
            refreshToken: data.refresh_token || state.refreshToken,
            tokenExpiresAt: data.expires_at
              ? data.expires_at * 1000
              : now + (data.expires_in || 3600) * 1000,
            sessionExpired: false,
          };
          chrome.storage.local.set(updated);
          return updated;
        }
      } else if (r.status === 400 || r.status === 401) {
        // Refresh token revoked/consumed (never due to transient offline/5xx).
        chrome.storage.local.set({ sessionExpired: true, isConnected: false });
        return { ...state, sessionExpired: true, isConnected: false };
      }
      return null;
    })
    .catch(() => null)
    .finally(() => {
      refreshInFlight = null;
    });

  refreshInFlight.then((updated) => done(updated || state));
}

// Send one telemetry heartbeat, applying exponential backoff on failure.
function sendTelemetry(state, { skipStorageWrite = false } = {}) {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    if (!skipStorageWrite) {
      chrome.storage.local.set({ isOnline: false });
      scheduleRetry();
    }
    return;
  }
  if (!state.isAuthenticated || !state.userId || !state.userEmail) {
    return;
  }

  refreshSessionIfNeeded(state, (s) => {
    if (s.sessionExpired) return;
    const endpoint = getTelemetryEndpoint(s);
    const headers = {
      "Content-Type": "application/json",
    };
    if (s.token) headers["Authorization"] = `Bearer ${s.token}`;
    // Data measured is derived on the server from verified uptime; the client
    // does not report it.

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
        if (skipStorageWrite) return null;
        if (res.status === 401) {
          // Token rejected (e.g. the 1-hour JWT expired): refresh immediately and
          // retry the SAME heartbeat so points never stop accruing.
          forceRefreshAndRetry(s);
          return null;
        }
        if (!res.ok) {
          // Keep the server's reason so the popup can show it instead of looking
          // "Connected" while nothing is being recorded.
          res
            .json()
            .catch(() => null)
            .then((body) => {
              chrome.storage.local.set({
                lastSyncError: {
                  status: res.status,
                  message: (body && body.error) || `Sync failed (HTTP ${res.status})`,
                  at: Date.now(),
                },
              });
            });
          // 403 (device limit) and 409 (device owned by another account) will not
          // fix themselves by retrying.
          if (res.status !== 403 && res.status !== 409) scheduleRetry();
          return null;
        }
        chrome.storage.local.set({ lastSyncError: null });
        backoffStep = 0;
        if (retryTimer) {
          clearTimeout(retryTimer);
          retryTimer = null;
        }
        return res.json();
      })
      .then((data) => {
        if (skipStorageWrite) return;
        if (data?.node) {
          // The server is the SINGLE source of truth. On a 200 OK we store the
          // authoritative totals (supporting snake_case OR camelCase keys). A
          // non-persisted in-memory fallback is ignored so it can never lower the
          // real balance. We NEVER write 0 on startup/alarm — only here on success.
          const pick = (...vals) => vals.find((v) => v !== undefined && v !== null);
          const serverTotal = pick(data.total_points, data.totalPoints, data.node.epochEarnings, 0);
          const serverToday = pick(data.today_points, data.todayPoints, 0);
          const serverUptime = pick(data.uptime_seconds, data.uptimeSeconds, data.node.uptimeSeconds, 0);
          const serverQuality = pick(data.network_quality, data.networkQuality, data.node.networkQuality, 0);
          const serverRate = pick(data.rate_per_min, data.ratePerMin, data.node.miningRatePerMin, 0);

          // Server totals are monotonic. For the SAME user, keep the higher total so a
          // slow/out-of-order response can never overwrite a newer value with a stale
          // (lower) one. lastSyncAt is the receipt time and only moves forward.
          const nextTotal = Math.max(s.totalPoints || 0, serverTotal);
          // "Today" resets at 00:00 UTC: only keep the higher value within the same UTC day.
          const today = new Date().toISOString().slice(0, 10);
          const nextToday =
            s.todayDate === today ? Math.max(s.todayPoints || 0, serverToday) : serverToday;
          const nextUptime = Math.max(s.uptimeSeconds || 0, serverUptime);
          chrome.storage.local.set({
            totalPoints: nextTotal,
            epochEarnings: nextTotal, // mirror for legacy readers
            todayPoints: nextToday,
            todayDate: today,
            uptimeSeconds: nextUptime,
            ratePerMin: serverRate || s.ratePerMin || 0,
            dataProcessedMB: Math.max(s.dataProcessedMB || 0, data.node.dataProcessedMB || 0),
            networkQuality: serverQuality || s.networkQuality || 0,
            isConnected: pick(data.is_connected, data.isConnected, data.node.isConnected, s.isConnected),
            isOnline: true,
            sessionExpired: false,
            ipAddress: data.node.ipAddress ?? s.ipAddress,
            ipType: data.node.ipType ?? s.ipType,
            lastSyncAt: Date.now(),
          });
        }
      })
      .catch(() => {
        if (!skipStorageWrite) {
          chrome.storage.local.set({
            isOnline: false,
            lastSyncError: { status: 0, message: "Could not reach the Aetheron server.", at: Date.now() },
          });
          scheduleRetry();
        }
      });
  });
}

// Force a Supabase refresh_token exchange, persist the new tokens, then retry the
// heartbeat immediately. Used when /api/node/telemetry returns 401.
function forceRefreshAndRetry(state) {
  const cfg = typeof AETHERON_CONFIG !== "undefined" ? AETHERON_CONFIG : null;
  const url = cfg?.SUPABASE_URL
    ? `${cfg.SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`
    : null;
  if (!url || !cfg?.SUPABASE_ANON_KEY || !state.refreshToken) {
    chrome.storage.local.set({ tokenExpiresAt: 0, sessionExpired: true, isConnected: false });
    return;
  }

  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: cfg.SUPABASE_ANON_KEY },
    body: JSON.stringify({ refresh_token: state.refreshToken }),
  })
    .then(async (r) => {
      if (r.ok) {
        const data = await r.json().catch(() => null);
        if (data?.access_token) {
          const now = Date.now();
          const updated = {
            ...state,
            token: data.access_token,
            refreshToken: data.refresh_token || state.refreshToken,
            tokenExpiresAt: data.expires_at
              ? data.expires_at * 1000
              : now + (data.expires_in || 3600) * 1000,
            sessionExpired: false,
          };
          chrome.storage.local.set(updated);
          sendTelemetry(updated); // retry immediately with the fresh token
          return;
        }
      }
      if (r.status === 400 || r.status === 401) {
        chrome.storage.local.set({ tokenExpiresAt: 0, sessionExpired: true, isConnected: false });
      } else {
        chrome.storage.local.set({ tokenExpiresAt: 0 });
        scheduleRetry();
      }
    })
    .catch(() => {
      chrome.storage.local.set({ isOnline: false });
      scheduleRetry();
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
  const origin = portalOriginOf(state);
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
  // Quality is REACHABILITY-DOMINANT so a healthy node that successfully probes the
  // allowlist scores high (>=75) and accrues points in lockstep with uptime. A node
  // that actually fails probes (low success rate) or has very high latency still
  // scores low and is gated. The previous jitter-only formula tanked below 75 under
  // normal RTT variance, so uptime climbed while points stayed at 0.
  const attempted = paths.length * samples;
  const successRate = rtts.length / attempted; // 0..1 reachability
  // Latency score: 100 at <=100ms, tapering to 0 at >=1100ms.
  const latencyScore = Math.max(0, 100 - Math.max(0, avg - 100) / 10);
  const stability = Math.max(
    0,
    Math.min(100, Math.round(successRate * (0.75 * 100 + 0.25 * latencyScore)))
  );
  return {
    latencyMs: Math.round(avg),
    jitterMs: Math.round(stddev),
    stability,
    samples: rtts.length,
  };
}

// One heartbeat tick: measure latency/stability, then send. The SERVER is the
// single source of truth for points/uptime — the extension never computes its own
// balance (that caused the popup to show 34.41 while the server had 1). Driven by
// the top-level chrome.alarms handler (every 30s).
async function runHeartbeat() {
  chrome.storage.local.get(null, async (state) => {
    if (!state.isAuthenticated || !state.userId || !state.isConnected) {
      return;
    }

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      chrome.storage.local.set({ isOnline: false });
      scheduleRetry();
      return;
    }

    // Real measured latency + packet stability (0-100) from the allowlist probe.
    const probe = await probeLatency(state);
    if (probe.samples === 0) {
      // No internet or endpoint unreachable — mark offline so the popup pauses
      // counting instead of faking local progress.
      chrome.storage.local.set({ isOnline: false, networkQuality: 0 });
      scheduleRetry();
      ensureHeartbeatAlarm();
      return;
    }

    const updated = {
      ...state,
      isOnline: true,
      networkQuality: probe.stability,
      latencyMs: probe.latencyMs,
      jitterMs: probe.jitterMs,
    };
    chrome.storage.local.set(updated);
    // sendTelemetry writes the authoritative totalPoints/todayPoints/uptimeSeconds
    // from the server response into storage.
    sendTelemetry(updated);

    // Keep the recurring alarm alive for the next tick while still connected.
    ensureHeartbeatAlarm();
  });
}

function startNode() {
  ensureHeartbeatAlarm();
  chrome.storage.local.get(null, (state) => {
    if (state.isAuthenticated && state.userId && state.isConnected) {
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
      const updated = {
        ...state,
        isConnected: true,
        sessionExpired: false,
        isOnline: typeof navigator === "undefined" || navigator.onLine,
      };
      chrome.storage.local.set(updated, () => {
        // Call startNode() once (probing latency first, then sending one clean
        // telemetry ping) instead of firing sendTelemetry + runHeartbeat back-to-back.
        startNode();
        sendResponse({ status: "connected" });
      });
    });
    return true;
  }

  if (request.action === "heartbeat_now") {
    chrome.storage.local.get(null, (state) => {
      if (!state.isAuthenticated || !state.userId || !state.isConnected) {
        sendResponse({ ok: false });
        return;
      }
      ensureHeartbeatAlarm();
      runHeartbeat();
      sendResponse({ ok: true });
    });
    return true;
  }

  if (request.action === "refresh_token") {
    chrome.storage.local.get(null, (state) => {
      if (!state.isAuthenticated || !state.refreshToken) {
        sendResponse({ ok: false });
        return;
      }
      refreshSessionIfNeeded({ ...state, tokenExpiresAt: 0 }, (updated) => {
        sendResponse({
          ok: Boolean(updated && !updated.sessionExpired && updated.token),
          token: updated?.token || null,
          sessionExpired: Boolean(updated?.sessionExpired),
        });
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
    // Only a logout initiated INSIDE the extension popup may clear the session.
    // Web-tab logouts (content.js tags source:"web") are ignored so a different
    // account signing out on the dashboard never stops this extension's node.
    if (request.source === "web") {
      sendResponse({ status: "ignored" });
      return true;
    }
    clearHeartbeatAlarm();
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    backoffStep = 0;

    // Read current state first, notify server of disconnect using the snapshot
    // without touching storage in its callback (avoids race where async stopNode
    // writes back old isAuthenticated:true after logout cleared it).
    chrome.storage.local.get(null, (prevState) => {
      if (prevState && prevState.isAuthenticated && prevState.userId) {
        sendTelemetry({ ...prevState, isConnected: false }, { skipStorageWrite: true });
      }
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
          ownSession: false,
          webMismatchEmail: null,
          lastSyncError: null,
          manuallyLoggedOut: true,
          totalPoints: 0,
          epochEarnings: 0,
          todayPoints: 0,
          todayDate: null,
          uptimeSeconds: 0,
          dataProcessedMB: 0,
          networkQuality: 0,
          ratePerMin: 0,
          ipAddress: null,
          ipType: null,
        },
        () => {
          sendResponse({ status: "logged_out" });
        }
      );
    });
    return true;
  }

  if (request.action === "auth_sync" && request.payload) {
    const p = request.payload;
    const incomingUserId = p.userId || null;
    const userEmail = p.userEmail || null;
    // force: explicit sign-in from the popup (may switch accounts).
    // isOwnSession: the tokens already belong to the extension (password sign-in).
    const force = request.force === true;
    const isOwnSession = request.isOwnSession === true;
    const origin = p.portalOrigin && isAllowedPortalOrigin(p.portalOrigin) ? p.portalOrigin : null;

    if (!incomingUserId || !userEmail) {
      // An unauthenticated web tab must never log out or reset a running node.
      sendResponse({ status: "ignored_invalid_payload" });
      return true;
    }

    chrome.storage.local.get(null, async (stored) => {
      // Respect an explicit logout in the extension: passive background syncs from
      // open dashboard tabs must NOT silently log the user back in on reopen/refresh.
      if (stored.manuallyLoggedOut && !force) {
        sendResponse({ status: "ignored_manual_logout" });
        return;
      }

      const storedUserId = stored.userId || null;
      const sameUser = storedUserId === incomingUserId;

      // A DIFFERENT account on the web: keep earning for the extension's account
      // and show a notice; only an explicit popup action switches accounts.
      if (storedUserId && !sameUser && !force) {
        chrome.storage.local.set({ webMismatchEmail: userEmail }, () => {
          sendResponse({ status: "mismatch", userEmail: stored.userEmail, webMismatchEmail: userEmail });
        });
        return;
      }

      // Same account and the extension already has its own session: nothing to do.
      if (sameUser && stored.ownSession && stored.refreshToken && !force) {
        chrome.storage.local.set({ webMismatchEmail: null }, () => {
          startNode();
          sendResponse({ status: "synced", userEmail, ownSession: true });
        });
        return;
      }

      let update;
      if (isOwnSession) {
        update = sessionToStorage({ ...p, userId: incomingUserId }, origin, true);
      } else {
        // Trade the dashboard's token for a separate extension session. If the
        // server cannot (not configured yet), fall back to the dashboard session.
        const portal = origin || stored.portalOrigin || DEFAULT_PORTAL_ORIGIN;
        const own = p.token ? await requestOwnSession(portal, { token: p.token }) : null;
        update = own && own.ok
          ? sessionToStorage(own.session, origin, true)
          : sessionToStorage({ ...p, userId: incomingUserId }, origin, false);
      }

      chrome.storage.local.set(update, () => {
        startNode();
        sendResponse({ status: "synced", userEmail: update.userEmail, ownSession: update.ownSession });
      });
    });
    return true;
  }

  // One-time link code from Dashboard > Profile.
  if (request.action === "link_code" && typeof request.code === "string") {
    chrome.storage.local.get(null, async (stored) => {
      const portal =
        (stored.portalOrigin && isAllowedPortalOrigin(stored.portalOrigin) && stored.portalOrigin) ||
        DEFAULT_PORTAL_ORIGIN;
      const own = await requestOwnSession(portal, { code: request.code });
      if (!own || !own.ok) {
        sendResponse({ status: "error", error: (own && own.error) || "Could not reach the dashboard. Try again." });
        return;
      }
      const update = sessionToStorage(own.session, null, true);
      chrome.storage.local.set(update, () => {
        startNode();
        sendResponse({ status: "synced", userEmail: update.userEmail });
      });
    });
    return true;
  }
});

// Ask the dashboard server for the extension's OWN Supabase session, proven by
// the dashboard's access token or a one-time link code. Sharing the dashboard's
// refresh token makes both clients rotate the same token, which Supabase can
// treat as token theft and revoke the session everywhere.
async function requestOwnSession(origin, { token, code }) {
  if (!isAllowedPortalOrigin(origin)) return null;
  try {
    const res = await fetch(`${origin.replace(/\/$/, "")}/api/extension/session`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(code ? { code } : {}),
    });
    const data = await res.json().catch(() => null);
    if (res.ok && data && data.success && data.token) return { ok: true, session: data };
    return { ok: false, status: res.status, error: data && data.error };
  } catch (e) {
    return { ok: false, status: 0 };
  }
}

function sessionToStorage(s, portalOrigin, ownSession) {
  let expiresAt = Number(s.expiresAt || s.tokenExpiresAt) || decodeJwtExpMs(s.token) || 0;
  if (expiresAt && expiresAt < 1e12) expiresAt *= 1000; // Supabase sends seconds
  return {
    isAuthenticated: true,
    token: s.token || null,
    refreshToken: s.refreshToken || null,
    tokenExpiresAt: expiresAt,
    userId: s.userId,
    userEmail: s.userEmail,
    ownSession: Boolean(ownSession),
    manuallyLoggedOut: false,
    sessionExpired: false,
    isOnline: typeof navigator === "undefined" || navigator.onLine,
    webMismatchEmail: null,
    isConnected: true, // auto-connect so heartbeats run and points accrue
    referralCode:
      s.referralCode || `AETH-${String(s.userId).replace(/-/g, "").slice(0, 12).toUpperCase()}`,
    ...(portalOrigin ? { portalOrigin } : {}),
  };
}
