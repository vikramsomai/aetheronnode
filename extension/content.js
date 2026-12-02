// Content script bridging Aetheron Web Dashboard and Chrome Extension
// Supports Production, Staging, Localhost, Google OAuth, and Dynamic Origins


// Helper to extract active session from page localStorage (including Supabase OAuth sessions)
function extractActivePageSession() {
  try {
    const currentOrigin = window.location.origin;

    // 1. Check custom Aetheron cache
    const customRaw =
      localStorage.getItem("aetheron_auth_user") ||
      localStorage.getItem("grass_auth_user");
    if (customRaw) {
      const parsed = JSON.parse(customRaw);
      if (parsed && (parsed.email || parsed.userEmail)) {
        return {
          userId: parsed.uid || parsed.userId || "",
          userEmail: parsed.email || parsed.userEmail || "",
          referralCode:
            parsed.referralCode ||
            `AETH-${(parsed.uid || parsed.userId || "NODE").slice(0, 6).toUpperCase()}`,
          token: parsed.token || "",
          refreshToken: parsed.refreshToken || "",
          expiresAt: parsed.expiresAt || 0,
          portalOrigin: currentOrigin,
        };
      }
    }

    // 2. Scan Supabase default keys for Google/OAuth sessions
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith("sb-") && key.endsWith("-auth-token")) {
        const item = JSON.parse(localStorage.getItem(key) || "{}");
        const user = item.user;
        const token = item.access_token;
        if (user && user.email) {
          return {
            userId: user.id || "",
            userEmail: user.email,
            referralCode: `AETH-${(user.id || "NODE").slice(0, 6).toUpperCase()}`,
            token: token || "",
            refreshToken: item.refresh_token || "",
            expiresAt: item.expires_at || 0,
            portalOrigin: currentOrigin,
          };
        }
      }
    }
  } catch (e) {
    console.debug("Session extraction check:", e);
  }
  return null;
}

// 1. Listen for direct messages from extension popup or background worker
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "query_page_auth") {
    const session = extractActivePageSession();
    if (session) {
      sendResponse({ success: true, payload: session });
    } else {
      sendResponse({
        success: false,
        error: "No active authenticated dashboard session found in this tab.",
      });
    }
    return true;
  }
});

let lastSyncedPayloadStr = null;

// 2. Listen for window broadcast events dispatched from the Web Dashboard
window.addEventListener("message", (event) => {
  if (event.source !== window) return;

  if (
    event.data &&
    (event.data.type === "AETHERON_AUTH_SYNC" ||
      event.data.type === "AETHERON_MANUAL_PUSH_SYNC" ||
      event.data.type === "GRASS_AUTH_SYNC")
  ) {
    const p = event.data.payload;
    if (p && (p.email || p.userEmail)) {
      const tokenTail = String(p.token || p.accessToken || "").slice(-16);
      const refreshTail = String(p.refreshToken || p.refresh_token || "").slice(-16);
      const payloadKey = `${p.uid || p.userId}_${p.email || p.userEmail}_${tokenTail}_${refreshTail}`;
      if (
        payloadKey === lastSyncedPayloadStr &&
        event.data.type !== "AETHERON_MANUAL_PUSH_SYNC"
      ) {
        return;
      }
      lastSyncedPayloadStr = payloadKey;

      const payload = {
        userId: p.uid || p.userId || "",
        userEmail: p.email || p.userEmail,
        referralCode:
          p.referralCode ||
          `AETH-${(p.uid || p.userId || "NODE").slice(0, 6).toUpperCase()}`,
        token: p.token || p.accessToken || "",
        refreshToken: p.refreshToken || p.refresh_token || "",
        expiresAt: p.expiresAt || p.expires_at || 0,
        portalOrigin: event.data.apiBase || window.location.origin,
      };

      const isManualPush = event.data.type === "AETHERON_MANUAL_PUSH_SYNC";
      chrome.runtime.sendMessage(
        { action: "auth_sync", force: isManualPush, payload },
        (res) => {
          if (res?.status === "synced") {
            window.postMessage({ type: "AETHERON_EXTENSION_SYNC_CONFIRMED" }, "*");
          }
        }
      );
    }
  }

  // Web dashboard logouts MUST NEVER reset or log out the extension node.
  // The extension runs independently as a background node with its own persistent session.
  if (
    event.data &&
    (event.data.type === "AETHERON_LOGOUT" ||
      event.data.type === "AETHERON_AUTH_LOGOUT")
  ) {
    lastSyncedPayloadStr = null;
    // Intentionally do NOT send a logout message to the extension.
  }
});

// 3. Initial sync check on page load. Ask the dashboard (AuthSync.tsx) to
// re-broadcast the current Supabase session immediately, then retry at 1s and 3s
// in case React hydrated after document_idle. AuthSync replies with AETHERON_AUTH_SYNC.
function requestSync() {
  try {
    window.postMessage({ type: "AETHERON_REQUEST_SYNC" }, window.location.origin);
  } catch (e) {}
}

function initialSessionPush() {
  requestSync();
  setTimeout(requestSync, 1000);
  setTimeout(requestSync, 3000);

  const session = extractActivePageSession();
  if (session && session.userEmail) {
    chrome.runtime.sendMessage({ action: "auth_sync", payload: session }, () => {
      if (chrome.runtime.lastError) {}
    });
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initialSessionPush);
} else {
  initialSessionPush();
}