// Aetheron Extension Controller (Production Ready - Dynamic Multi-Environment)

class AetheronPopup {
  constructor() {
    this.state = {
      isAuthenticated: false,
      token: null,
      userId: null,
      userEmail: null,
      referralCode: null,
      portalOrigin: "https://app.aetheronnode.com",
      isConnected: false,
      totalPoints: 0,
      epochEarnings: 0,
      todayPoints: 0,
      todayDate: null,
      dataProcessedMB: 0,
      uptimeSeconds: 0,
      networkQuality: 0,
      lastSyncAt: 0,
      ipType: null,
      ipAddress: null,
    };

    this.init();
  }

  getPortalOrigin() {
    if (this.state.portalOrigin && this.state.portalOrigin.startsWith("http")) {
      return this.state.portalOrigin;
    }
    return typeof AETHERON_CONFIG !== "undefined"
      ? AETHERON_CONFIG.DEFAULT_PORTAL_ORIGIN
      : "https://app.aetheronnode.com";
  }

  async init() {
    await this.loadStoredData();
    this.setupEventListeners();
    this.renderView();

    // If currently unauthenticated, attempt a silent auto-sync from any open dashboard tab
    if (!this.state.isAuthenticated) {
      this.attemptAutoSyncFromTabs(true);
    } else {
      this.syncStatusWithServer();
    }

    // Poll storage for updates while popup is open
    setInterval(() => {
      chrome.storage.local.get(null, (data) => {
        if (data) {
          const authChanged =
            Boolean(data.isAuthenticated) !== Boolean(this.state.isAuthenticated) ||
            data.userEmail !== this.state.userEmail;
          this.mergeMonotonic(data);
          if (authChanged) {
            this.renderView();
          } else if (this.state.isAuthenticated) {
            this.updateDisplay();
          }
        }
      });
    }, 1000);
  }

  // Merge incoming storage state. totalPoints/todayPoints/uptimeSeconds are the
  // SERVER's authoritative values (written by background.js only from persisted
  // responses). For the SAME user we never lower them (guards out-of-order/stale
  // writes); on an account switch (different userId) we adopt the new user's values.
  mergeMonotonic(data) {
    const sameUser =
      data.userId === undefined || data.userId === this.state.userId;
    const prev = this.state;
    this.state = { ...this.state, ...data };
    if (data.totalPoints === undefined && data.epochEarnings !== undefined) {
      this.state.totalPoints = data.epochEarnings;
    }
    if (sameUser) {
      this.state.totalPoints = Math.max(prev.totalPoints || 0, this.state.totalPoints || 0);
      if (prev.todayDate === this.state.todayDate) {
        this.state.todayPoints = Math.max(prev.todayPoints || 0, this.state.todayPoints || 0);
      }
      this.state.uptimeSeconds = Math.max(prev.uptimeSeconds || 0, this.state.uptimeSeconds || 0);
      if (this.state.epochEarnings !== undefined) {
        this.state.epochEarnings = this.state.totalPoints;
      }
    }
  }

  async loadStoredData() {
    return new Promise((resolve) => {
      chrome.storage.local.get(null, (data) => {
        if (data) {
          this.mergeMonotonic(data);
        }
        resolve();
      });
    });
  }

  renderView() {
    const authView = document.getElementById("auth-view");
    const nodeView = document.getElementById("node-view");

    const isAuthed = Boolean(
      this.state.isAuthenticated && this.state.userId && this.state.userEmail
    );

    if (isAuthed) {
      if (authView) authView.style.display = "none";
      if (nodeView) nodeView.style.display = "flex";
      this.updateDisplay();
    } else {
      if (authView) authView.style.display = "flex";
      if (nodeView) nodeView.style.display = "none";
    }
  }

  setupEventListeners() {
    // 1-Click Sync Button (Google / Active Dashboard Session)
    const syncBtn = document.getElementById("auth-web-sync-btn");
    if (syncBtn) {
      syncBtn.addEventListener("click", () => this.attemptAutoSyncFromTabs(false));
    }

    // Open Dashboard Button
    const openDashBtn = document.getElementById("auth-open-dash-btn");
    if (openDashBtn) {
      openDashBtn.addEventListener("click", () => {
        chrome.tabs.create({ url: `${this.getPortalOrigin()}/dashboard` });
      });
    }

    // Continue with Google: open the web login (app subdomain) in a new tab. After
    // the user finishes, content.js auto-syncs the session back into the extension.
    const googleBtn = document.getElementById("auth-google-btn");
    if (googleBtn) {
      googleBtn.addEventListener("click", () => {
        chrome.tabs.create({ url: `${this.getPortalOrigin()}/login` });
      });
    }

    // Switch to Web Account: pull the web tab's session and adopt it (overwrites the
    // current extension account on explicit user action only).
    const switchBtn = document.getElementById("web-switch-btn");
    if (switchBtn) {
      switchBtn.addEventListener("click", () => this.attemptAutoSyncFromTabs(false));
    }

    // Portal link in header
    const portalLink = document.getElementById("nav-login-portal");
    if (portalLink) {
      portalLink.addEventListener("click", (e) => {
        e.preventDefault();
        chrome.tabs.create({ url: `${this.getPortalOrigin()}/dashboard` });
      });
    }

    // Accordions
    this.setupAccordions();

    // Key Pair Button
    const keyBtn = document.getElementById("auth-key-btn");
    if (keyBtn) {
      keyBtn.addEventListener("click", () => this.handleKeyPair());
    }

    // Email/Password Form Submit
    const authForm = document.getElementById("auth-form");
    if (authForm) {
      authForm.addEventListener("submit", (e) => {
        e.preventDefault();
        this.handlePasswordSignIn();
      });
    }

    // Sign Out Button
    const logoutBtn = document.getElementById("logout-btn");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", () => this.handleSignOut());
    }

    // Power toggle button
    const powerBtn = document.getElementById("power-btn");
    if (powerBtn) {
      powerBtn.addEventListener("click", () => {
        if (!this.state.isAuthenticated) {
          this.renderView();
          return;
        }
        if (this.state.isConnected) {
          this.disconnect();
        } else {
          this.connect();
        }
      });
    }

    // Referral Copy button
    const refBtn = document.getElementById("referral-button");
    if (refBtn) {
      refBtn.addEventListener("click", () => this.copyReferralLink());
    }

    // Links to dashboard & rewards
    const dashLink = document.getElementById("dashboard-btn");
    if (dashLink) {
      dashLink.addEventListener("click", (e) => {
        e.preventDefault();
        chrome.tabs.create({ url: `${this.getPortalOrigin()}/dashboard` });
      });
    }

    const rewardsLink = document.getElementById("rewards-link");
    if (rewardsLink) {
      rewardsLink.addEventListener("click", (e) => {
        e.preventDefault();
        chrome.tabs.create({ url: `${this.getPortalOrigin()}/dashboard/rewards` });
      });
    }

    // Chrome Storage change listener
    chrome.storage.onChanged.addListener((changes, namespace) => {
      if (namespace === "local") {
        const patch = {};
        for (const [key, change] of Object.entries(changes)) {
          patch[key] = change.newValue;
        }
        this.mergeMonotonic(patch);
        if ("isAuthenticated" in changes || "userId" in changes) {
          this.renderView();
        } else if (this.state.isAuthenticated) {
          this.updateDisplay();
        }
      }
    });
  }

  setupAccordions() {
    const keyHeader = document.getElementById("header-key-accordion");
    const keyBody = document.getElementById("body-key-accordion");
    const keyArrow = document.getElementById("arrow-key");

    const pwdHeader = document.getElementById("header-pwd-accordion");
    const pwdBody = document.getElementById("body-pwd-accordion");
    const pwdArrow = document.getElementById("arrow-pwd");

    if (keyHeader && keyBody) {
      keyHeader.addEventListener("click", () => {
        const isClosed = keyBody.style.display === "none";
        keyBody.style.display = isClosed ? "flex" : "none";
        if (keyArrow) keyArrow.textContent = isClosed ? "▾" : "▸";
      });
    }

    if (pwdHeader && pwdBody) {
      pwdHeader.addEventListener("click", () => {
        const isClosed = pwdBody.style.display === "none";
        pwdBody.style.display = isClosed ? "flex" : "none";
        if (pwdArrow) pwdArrow.textContent = isClosed ? "▾" : "▸";
      });
    }
  }

  // 1-Click Sync with any active browser tab running the Web Dashboard
  async attemptAutoSyncFromTabs(silent = false) {
    const syncBtnText = document.getElementById("sync-btn-text");
    if (!silent && syncBtnText) syncBtnText.textContent = "Scanning Browser Tabs...";

    const patterns =
      typeof AETHERON_CONFIG !== "undefined"
        ? AETHERON_CONFIG.SUPPORTED_PORTAL_PATTERNS
        : [
            "https://app.aetheronnode.com/*",
            "https://*.aetheronnode.com/*",
            "https://aetheronnode.com/*",
          ];

    try {
      const tabs = await new Promise((resolve) => {
        chrome.tabs.query({ url: patterns }, (res) => resolve(res || []));
      });

      if (tabs.length === 0) {
        if (!silent) {
          this.showFeedback(
            "No active dashboard tab open. Opening dashboard now — please log in with Google or Email!",
            "info"
          );
          chrome.tabs.create({ url: `${this.getPortalOrigin()}/dashboard` });
        }
        return;
      }

      // Query tabs in sequence until one replies with valid auth payload
      let foundSession = null;
      for (const tab of tabs) {
        if (!tab.id) continue;
        try {
          const res = await new Promise((resolve) => {
            chrome.tabs.sendMessage(tab.id, { action: "query_page_auth" }, (response) => {
              if (chrome.runtime.lastError) {
                resolve(null);
              } else {
                resolve(response);
              }
            });
          });

          if (res?.success && res.payload?.userEmail) {
            foundSession = res.payload;
            if (tab.url) {
              try {
                foundSession.portalOrigin = new URL(tab.url).origin;
              } catch (e) {}
            }
            break;
          }
        } catch (e) {
          // ignore tab message failure
        }
      }

      if (foundSession) {
        await this.applyAuthenticatedSession(foundSession);
        this.showFeedback(`Linked to ${foundSession.userEmail}!`, "success");
      } else if (!silent) {
        this.showFeedback(
          "Dashboard tab is open, but you are not signed in yet. Please log in on the page, then click Sync again.",
          "info"
        );
      }
    } catch (err) {
      if (!silent) {
        this.showFeedback("Error scanning tabs. Try copying key from Profile instead.", "error");
      }
    } finally {
      if (!silent && syncBtnText) syncBtnText.textContent = "Sync with Active Web Session";
    }
  }

  // Connect via Quick Key from Dashboard Profile
  async handleKeyPair() {
    const input = document.getElementById("auth-key-input");
    if (!input) return;
    const rawVal = input.value.trim();

    if (!rawVal) {
      this.showFeedback("Please paste your Quick Link Key from the Dashboard Profile.", "error");
      return;
    }

    try {
      let keyDataStr = rawVal;
      if (keyDataStr.startsWith("AETHKEY:")) {
        keyDataStr = atob(keyDataStr.replace("AETHKEY:", ""));
      }
      const data = JSON.parse(keyDataStr);

      if (data && (data.userEmail || data.email)) {
        await this.applyAuthenticatedSession({
          userId: data.userId || data.uid,
          userEmail: data.userEmail || data.email,
          token: data.token || "",
          referralCode: data.referralCode,
          portalOrigin: data.portalOrigin,
        });
        this.showFeedback("Pairing successful!", "success");
      } else {
        this.showFeedback("Invalid Quick Key format. Copy a fresh key from Profile.", "error");
      }
    } catch (e) {
      this.showFeedback("Could not parse Link Key. Please copy it directly from your Profile.", "error");
    }
  }

  // Password-based sign in via Supabase REST
  async handlePasswordSignIn() {
    const emailInput = document.getElementById("auth-email");
    const passwordInput = document.getElementById("auth-password");
    const submitBtn = document.getElementById("auth-submit-btn");
    const submitText = document.getElementById("auth-submit-text");

    if (!emailInput || !passwordInput) return;
    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (!email || !password) {
      this.showFeedback("Please enter both email and password.", "error");
      return;
    }

    if (submitBtn) submitBtn.disabled = true;
    if (submitText) submitText.textContent = "Authenticating...";

    const authUrl =
      typeof AETHERON_CONFIG !== "undefined"
        ? AETHERON_CONFIG.SUPABASE_AUTH_URL
        : "https://nudkbpzdqeflbiizogwk.supabase.co/auth/v1/token?grant_type=password";

    const anonKey =
      typeof AETHERON_CONFIG !== "undefined"
        ? AETHERON_CONFIG.SUPABASE_ANON_KEY
        : "sb_publishable_bw_ULpET94AQWw1OATl6KA_DB6l2PPJ";

    try {
      const response = await fetch(authUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: anonKey,
        },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        const message =
          data.error_description ||
          data.message ||
          data.msg ||
          "Authentication failed. If you used Google to sign up, use 1-Click Sync!";
        this.showFeedback(message, "error");
        return;
      }

      if (data.access_token && data.user) {
        await this.applyAuthenticatedSession({
          token: data.access_token,
          refreshToken: data.refresh_token,
          userId: data.user.id,
          userEmail: data.user.email,
        });
        passwordInput.value = "";
        // Direct login: start the node immediately and switch to the connected view.
        this.state.isConnected = true;
        chrome.storage.local.set({ isConnected: true, lastTickAt: Date.now() });
        chrome.runtime.sendMessage({ type: "START_NODE" });
        chrome.runtime.sendMessage({ action: "connect" }, () => this.syncStatusWithServer());
        this.updateDisplay();
        this.showFeedback("Signed in. Node connecting...", "success");
      } else {
        this.showFeedback("Unexpected auth response format.", "error");
      }
    } catch (err) {
      this.showFeedback("Network error contacting auth gateway.", "error");
    } finally {
      if (submitBtn) submitBtn.disabled = false;
      if (submitText) submitText.textContent = "Authorize with Password";
    }
  }

  async applyAuthenticatedSession(payload) {
    const authPayload = {
      isAuthenticated: true,
      token: payload.token || "",
      refreshToken: payload.refreshToken || "",
      userId: payload.userId || payload.uid || "user-aeth",
      userEmail: payload.userEmail || payload.email || "node@aetheronnode.com",
      webMismatchEmail: null,
      referralCode:
        payload.referralCode ||
        `AETH-${(payload.userId || payload.uid || "NODE").slice(0, 6).toUpperCase()}`,
      portalOrigin: payload.portalOrigin || this.getPortalOrigin(),
    };

    await new Promise((resolve) => chrome.storage.local.set(authPayload, resolve));

    // Message background service worker
    chrome.runtime.sendMessage({
      action: "auth_sync",
      payload: authPayload,
    });

    this.state = { ...this.state, ...authPayload };
    this.renderView();
  }

  handleSignOut() {
    chrome.runtime.sendMessage({ action: "logout" }, () => {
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
          this.state.isAuthenticated = false;
          this.state.token = null;
          this.state.userId = null;
          this.state.userEmail = null;
          this.state.isConnected = false;
          this.renderView();
          this.showFeedback("Successfully disconnected and logged out.", "info");
        }
      );
    });
  }

  showFeedback(msg, type = "info") {
    const box = document.getElementById("auth-feedback");
    if (!box) return;
    box.textContent = msg;
    box.className = `auth-feedback ${type}`;
    box.style.display = "block";
  }

  connect() {
    if (!this.state.isAuthenticated) {
      this.renderView();
      return;
    }
    this.state.isConnected = true;
    this.updateDisplay();
    chrome.runtime.sendMessage({ action: "connect" }, () => {
      this.syncStatusWithServer();
    });
  }

  async syncStatusWithServer(force = false) {
    if (!this.state.isAuthenticated || !this.state.userId) return;
    const now = Date.now();
    // 15-second throttle to avoid slamming the status endpoint on repeated popup clicks
    if (!force && this._lastStatusFetchAt && now - this._lastStatusFetchAt < 15000) {
      return;
    }
    this._lastStatusFetchAt = now;
    try {
      const endpoint = `${this.getPortalOrigin()}/api/node/status?monthOffset=0`;
      const headers = {};
      if (this.state.token) headers["Authorization"] = `Bearer ${this.state.token}`;
      if (this.state.userId) headers["x-node-user-id"] = this.state.userId;
      const res = await fetch(endpoint, { headers });
      if (res.ok) {
        const data = await res.json();
        if (data.node) {
          // Authoritative server totals (status reads Postgres). Keep the higher value
          // for the same user so a stale/out-of-order read can never lower the display.
          const serverTotal = Math.max(
            this.state.totalPoints || 0,
            data.totalPoints ?? data.node.epochEarnings ?? 0
          );
          const todayUtc = new Date().toISOString().slice(0, 10);
          const updates = {
            totalPoints: serverTotal,
            epochEarnings: serverTotal,
            // "Today" resets at 00:00 UTC: only keep the higher value within the same UTC day.
            todayPoints:
              this.state.todayDate === todayUtc
                ? Math.max(this.state.todayPoints || 0, data.todayPoints ?? 0)
                : data.todayPoints ?? 0,
            todayDate: todayUtc,
            // data.node is whichever device pinged last; only adopt its per-device
            // counters when it is THIS device.
            ...(data.node.nodeId && data.node.nodeId === (this.state.nodeId || this.state.deviceId)
              ? {
                  uptimeSeconds: Math.max(this.state.uptimeSeconds || 0, data.node.uptimeSeconds ?? 0),
                  dataProcessedMB: Math.max(this.state.dataProcessedMB || 0, data.node.dataProcessedMB ?? 0),
                  networkQuality: data.node.networkQuality ?? this.state.networkQuality,
                  ipAddress: data.node.ipAddress ?? this.state.ipAddress,
                  ipType: data.node.ipType ?? this.state.ipType,
                }
              : {}),
            lastSyncAt: Date.now(),
          };
          chrome.storage.local.set(updates);
          this.state = { ...this.state, ...updates };
          this.updateDisplay();
        }
      }
    } catch (e) {
      // ignore network errors
    }
  }

  disconnect() {
    chrome.runtime.sendMessage({ action: "disconnect" }, () => {
      this.state.isConnected = false;
      this.updateDisplay();
    });
  }

  formatTime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  }

  copyReferralLink() {
    const refBtnText = document.getElementById("ref-btn-text");
    const code = this.state.referralCode || "AETH-NODE";
    const refUrl = `${this.getPortalOrigin()}/signup?ref=${code}`;

    navigator.clipboard.writeText(refUrl).catch(() => {});

    if (refBtnText) {
      const originalText = refBtnText.textContent;
      refBtnText.textContent = "Copied to Clipboard!";
      setTimeout(() => {
        refBtnText.textContent = originalText;
      }, 2000);
    }
  }

  updateDisplay() {
    const userEmailEl = document.getElementById("user-email");
    const earningsEl = document.getElementById("earnings");
    const dataProcessedEl = document.getElementById("data-processed");
    const uptimeEl = document.getElementById("uptime");
    const qualityPercentageEl = document.getElementById("quality-percentage");
    const qualityProgressEl = document.getElementById("quality-progress");
    const ipTypeLabel = document.getElementById("ip-type-label");
    const connectionPill = document.getElementById("connection-pill");
    const radarDot = document.getElementById("radar-dot");
    const statusLabel = document.getElementById("status-label");
    const ipDisplay = document.getElementById("ip-display");
    const powerBtn = document.getElementById("power-btn");
    const powerBtnText = document.getElementById("power-btn-text");
    const earningRate = document.getElementById("earning-rate");
    const envBadge = document.getElementById("env-badge");

    if (userEmailEl) {
      userEmailEl.textContent = this.state.userEmail || "Active Node";
    }

    // Non-intrusive notice when the web dashboard is signed into a different
    // account. The extension keeps earning for ITS account regardless.
    const mismatch = document.getElementById("web-mismatch-notice");
    const mismatchText = document.getElementById("web-mismatch-text");
    if (mismatch && mismatchText) {
      if (this.state.webMismatchEmail && this.state.webMismatchEmail !== this.state.userEmail) {
        mismatchText.textContent =
          `Web dashboard is signed into ${this.state.webMismatchEmail} — extension remains linked to ${this.state.userEmail}.`;
        mismatch.style.display = "block";
      } else {
        mismatch.style.display = "none";
      }
    }

    if (envBadge) {
      const isLocal = (this.state.portalOrigin || "").includes("localhost");
      envBadge.textContent = isLocal ? "Aetheron Devnet (Local)" : "Aetheron Mainnet v2.2.0";
    }

    if (earningsEl) {
      // Authoritative base from storage (totalPoints preferred, epochEarnings fallback).
      const baseTotal = this.state.totalPoints ?? this.state.epochEarnings ?? 0;
      // Reset the interpolation origin whenever the server pushes a new total or a
      // new lastSyncAt (from background.js via chrome.storage).
      if (this._lastEarnings !== baseTotal || this._baseSyncAt !== this.state.lastSyncAt) {
        this._lastEarnings = baseTotal;
        this._baseSyncAt = this.state.lastSyncAt;
        this._baseAt = Date.now();
      }
      const ratePerSec = (1.25 / 60) * ((this.state.networkQuality || 0) / 100);
      const elapsedSec = this._baseAt ? Math.min(35, Math.max(0, (Date.now() - this._baseAt) / 1000)) : 0;
      const interpolated =
        baseTotal + (this.state.isConnected ? ratePerSec * elapsedSec : 0);
      earningsEl.textContent = interpolated.toFixed(2);
      earningsEl.title = `${(this.state.todayPoints || 0).toFixed(2)} earned today`;
    }

    if (dataProcessedEl) {
      dataProcessedEl.textContent = `${(this.state.dataProcessedMB || 0).toFixed(1)} MB`;
    }

    if (uptimeEl) {
      uptimeEl.textContent = this.formatTime(this.state.uptimeSeconds || 0);
    }

    const quality = this.state.networkQuality || 0;
    if (qualityPercentageEl) qualityPercentageEl.textContent = `${quality}%`;
    if (qualityProgressEl) qualityProgressEl.style.width = `${quality}%`;

    if (ipTypeLabel) {
      ipTypeLabel.textContent =
        this.state.ipType === "residential"
          ? "Residential IP"
          : this.state.ipType === "datacenter"
          ? "Datacenter IP"
          : this.state.ipType === "vpn"
          ? "VPN/Proxy IP"
          : "Detecting...";
    }

    if (ipDisplay) {
      ipDisplay.textContent = this.state.ipAddress || "Detecting...";
    }

    if (this.state.isConnected) {
      if (connectionPill) connectionPill.className = "connection-pill";
      if (radarDot) radarDot.className = "radar-dot pulse";
      if (statusLabel) statusLabel.textContent = "Node Connected";
      if (powerBtn) {
        powerBtn.className = "btn-main disconnect";
        if (powerBtnText) powerBtnText.textContent = "Disconnect Node";
      }
      if (earningRate) earningRate.textContent = "+1.25/m";
    } else {
      if (connectionPill) connectionPill.className = "connection-pill disconnected";
      if (radarDot) radarDot.className = "radar-dot disconnected";
      if (statusLabel) statusLabel.textContent = "Node Disconnected";
      if (powerBtn) {
        powerBtn.className = "btn-main connect";
        if (powerBtnText) powerBtnText.textContent = "Connect Aetheron Node";
      }
      if (earningRate) earningRate.textContent = "0.00/m";
    }
  }
}

// Instantiate popup when DOM is ready
document.addEventListener("DOMContentLoaded", () => {
  new AetheronPopup();
});