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
    const saved = this.state.portalOrigin;
    const devOk = typeof AETHERON_CONFIG !== "undefined" && AETHERON_CONFIG.ALLOW_DEV_ORIGINS === true;
    try {
      const url = new URL(saved);
      const host = url.hostname.toLowerCase();
      const prod = (host === "aetheronnode.com" || host === "app.aetheronnode.com") && url.protocol === "https:";
      const dev = devOk && (host === "localhost" || host === "127.0.0.1");
      if (prod || dev) return saved.replace(/\/$/, "");
    } catch (e) {
      // fall through to the default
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

    if (authView) authView.hidden = isAuthed;
    if (nodeView) nodeView.hidden = !isAuthed;
    if (isAuthed) this.updateDisplay();
  }

  setupEventListeners() {
    // 1-Click Sync Button (Google / Active Dashboard Session)
    const syncBtn = document.getElementById("auth-web-sync-btn");
    if (syncBtn) {
      syncBtn.addEventListener("click", () => this.attemptAutoSyncFromTabs(false));
    }

    const signupLink = document.getElementById("signup-link");
    if (signupLink) {
      signupLink.addEventListener("click", (e) => {
        e.preventDefault();
        chrome.tabs.create({ url: `${this.getPortalOrigin()}/signup` });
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
    const pairs = [
      ["header-key-accordion", "body-key-accordion"],
      ["header-pwd-accordion", "body-pwd-accordion"],
    ];
    for (const [headId, bodyId] of pairs) {
      const head = document.getElementById(headId);
      const body = document.getElementById(bodyId);
      if (!head || !body) continue;
      head.addEventListener("click", () => {
        const open = head.getAttribute("aria-expanded") !== "true";
        head.setAttribute("aria-expanded", String(open));
        body.hidden = !open;
        if (open) {
          const field = body.querySelector("input");
          if (field) field.focus();
        }
      });
    }
  }

  // Sync with any open browser tab that is signed in to the web dashboard
  async attemptAutoSyncFromTabs(silent = false) {
    const syncBtnText = document.getElementById("sync-btn-text");
    if (!silent && syncBtnText) syncBtnText.textContent = "Looking for a dashboard tab…";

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
            "No dashboard tab is open. Sign in on the dashboard tab that just opened, then sync again.",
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
        const res = await this.applyAuthenticatedSession(foundSession, { force: true });
        if (res && res.status === "synced") {
          this.showFeedback(`Linked to ${res.userEmail || foundSession.userEmail}`, "success");
        }
      } else if (!silent) {
        this.showFeedback(
          "The dashboard tab is not signed in yet. Sign in there, then sync again.",
          "info"
        );
      }
    } catch (err) {
      if (!silent) {
        this.showFeedback("Could not read your open tabs. Paste a link code instead.", "error");
      }
    } finally {
      if (!silent && syncBtnText) syncBtnText.textContent = "Sync from dashboard tab";
    }
  }

  // One-time link code from Dashboard > Profile (e.g. AETH-7F3K9-2QX4M). The
  // background worker redeems it for the extension's own session.
  async handleKeyPair() {
    const input = document.getElementById("auth-key-input");
    const btn = document.getElementById("auth-key-btn");
    if (!input) return;
    const code = input.value.trim().toUpperCase();

    if (!/^AETH-?[A-Z0-9]{5}-?[A-Z0-9]{5}$/.test(code)) {
      this.showFeedback(
        code.startsWith("AETHKEY:")
          ? "Old link keys no longer work. Create a link code in Dashboard › Profile"
          : "Paste the link code from Dashboard › Profile, like AETH-7F3K9-2QX4M",
        "error"
      );
      return;
    }

    if (btn) btn.disabled = true;
    try {
      const res = await new Promise((resolve) =>
        chrome.runtime.sendMessage({ action: "link_code", code }, (r) => resolve(r || null))
      );
      if (res && res.status === "synced") {
        input.value = "";
        await this.loadStoredData();
        this.renderView();
        this.syncStatusWithServer(true);
      } else {
        this.showFeedback((res && res.error) || "Could not link with that code. Create a new one.", "error");
      }
    } finally {
      if (btn) btn.disabled = false;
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
      this.showFeedback("Enter your email and password", "error");
      return;
    }

    if (submitBtn) submitBtn.disabled = true;
    if (submitText) submitText.textContent = "Signing in…";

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
          "Sign-in failed. If you signed up with Google, use Sync from dashboard tab instead.";
        this.showFeedback(message, "error");
        return;
      }

      if (data.access_token && data.user) {
        await this.applyAuthenticatedSession(
          {
            token: data.access_token,
            refreshToken: data.refresh_token,
            expiresAt: data.expires_at || 0,
            userId: data.user.id,
            userEmail: data.user.email,
          },
          { force: true, isOwnSession: true }
        );
        passwordInput.value = "";
        this.syncStatusWithServer(true);
      } else {
        this.showFeedback("Unexpected response from the sign-in service", "error");
      }
    } catch (err) {
      this.showFeedback("Could not reach the sign-in service. Check your connection.", "error");
    } finally {
      if (submitBtn) submitBtn.disabled = false;
      if (submitText) submitText.textContent = "Sign in";
    }
  }

  async applyAuthenticatedSession(payload, { force = false, isOwnSession = false } = {}) {
    const userId = payload.userId || payload.uid;
    const userEmail = payload.userEmail || payload.email;
    if (!userId || !userEmail) {
      this.showFeedback("That session has no account details. Sign in again on the dashboard.", "error");
      return null;
    }
    const res = await new Promise((resolve) =>
      chrome.runtime.sendMessage(
        {
          action: "auth_sync",
          force,
          isOwnSession,
          payload: {
            userId,
            userEmail,
            token: payload.token || "",
            refreshToken: payload.refreshToken || "",
            expiresAt: payload.tokenExpiresAt || payload.expiresAt || 0,
            referralCode: payload.referralCode,
            portalOrigin: payload.portalOrigin,
          },
        },
        (r) => resolve(r || null)
      )
    );
    await this.loadStoredData();
    this.renderView();
    return res;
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
          this.showFeedback("Signed out. The node has stopped on this browser.", "info");
        }
      );
    });
  }

  showFeedback(msg, type = "info") {
    const box = document.getElementById("auth-feedback");
    if (!box) return;
    box.textContent = msg;
    box.className = `notice ${type}`;
    box.hidden = false;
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
    const code = this.state.referralCode;
    if (!code) return;
    const refUrl = `${this.getPortalOrigin()}/signup?ref=${code}`;

    navigator.clipboard.writeText(refUrl).catch(() => {});

    if (refBtnText) {
      const originalText = refBtnText.textContent;
      refBtnText.textContent = "Link copied";
      setTimeout(() => {
        refBtnText.textContent = originalText;
      }, 2000);
    }
  }

  // Seasons of 12 monthly epochs in UTC: Season 1 · Epoch 1 = December 2026, a new
  // season every 1 December; November 2026 is Genesis. Same rules as the dashboard
  // (web/src/lib/epoch.ts).
  epochLabel(now = new Date()) {
    const index = (now.getUTCFullYear() - 2026) * 12 + now.getUTCMonth() - 11;
    if (index < 0) return "Genesis";
    const season = Math.floor(index / 12) + 1;
    const epoch = (index % 12) + 1;
    return `Season ${season} · Epoch ${epoch}`;
  }

  // Uptime points per minute at this quality (matches record_node_heartbeat:
  // 1.25 × quality factor with a 0.25 floor; the streak bonus is added server-side).
  ratePerMin(quality) {
    return 1.25 * Math.max(0.25, Math.min(1, (quality || 0) / 100));
  }

  renderMeter(el, quality) {
    if (!el) return;
    const segments = 24;
    if (el.childElementCount !== segments) {
      el.replaceChildren(...Array.from({ length: segments }, () => document.createElement("span")));
    }
    const lit = Math.round((Math.max(0, Math.min(100, quality)) / 100) * segments);
    Array.from(el.children).forEach((seg, i) => seg.classList.toggle("on", i < lit));
    el.classList.toggle("low", quality > 0 && quality < 50);
    el.setAttribute("aria-valuenow", String(quality));
  }

  updateDisplay() {
    const $ = (id) => document.getElementById(id);
    const connected = Boolean(this.state.isConnected);
    const quality = Math.round(this.state.networkQuality || 0);

    const emailEl = $("user-email");
    if (emailEl) {
      emailEl.textContent = this.state.userEmail || "";
      emailEl.title = this.state.userEmail || "";
    }

    // The web dashboard may be signed in to another account; the extension keeps
    // earning for its own account until the user switches.
    const mismatch = $("web-mismatch-notice");
    const mismatchText = $("web-mismatch-text");
    if (mismatch && mismatchText) {
      const other = this.state.webMismatchEmail;
      if (other && other !== this.state.userEmail) {
        mismatchText.textContent = `The dashboard is signed in as ${other}. This node keeps earning for ${this.state.userEmail}.`;
        mismatch.hidden = false;
      } else {
        mismatch.hidden = true;
      }
    }

    const epochEl = $("epoch-label");
    if (epochEl) epochEl.textContent = this.epochLabel();

    const envBadge = $("env-badge");
    if (envBadge) {
      let version = "";
      try {
        version = chrome.runtime.getManifest().version;
      } catch (e) {
        version = typeof AETHERON_CONFIG !== "undefined" ? AETHERON_CONFIG.VERSION : "";
      }
      const isLocal = /localhost|127\.0\.0\.1/.test(this.state.portalOrigin || "");
      envBadge.textContent = `v${version}${isLocal ? " · local" : ""}`;
    }

    const earningsEl = $("earnings");
    if (earningsEl) {
      // Server total from storage, interpolated between heartbeats so the figure
      // moves while connected. Capped so it never runs far ahead of the server.
      const baseTotal = this.state.totalPoints ?? this.state.epochEarnings ?? 0;
      if (this._lastEarnings !== baseTotal || this._baseSyncAt !== this.state.lastSyncAt) {
        this._lastEarnings = baseTotal;
        this._baseSyncAt = this.state.lastSyncAt;
        this._baseAt = Date.now();
      }
      const elapsedSec = this._baseAt ? Math.min(60, Math.max(0, (Date.now() - this._baseAt) / 1000)) : 0;
      const shown = baseTotal + (connected ? (this.ratePerMin(quality) / 60) * elapsedSec : 0);
      earningsEl.textContent = shown.toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
    }

    const todayEl = $("today-points");
    if (todayEl) {
      const today = this.state.todayPoints || 0;
      todayEl.textContent = `+${today.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} today`;
    }

    const rateEl = $("earning-rate");
    if (rateEl) {
      rateEl.textContent = connected ? `+${this.ratePerMin(quality).toFixed(2)} per min` : "paused";
      rateEl.classList.toggle("paused", !connected);
    }

    const led = $("radar-dot");
    if (led) led.className = connected ? "led on" : "led";
    const statusLabel = $("status-label");
    if (statusLabel) statusLabel.textContent = connected ? "Connected" : "Paused";

    const qualityEl = $("quality-percentage");
    if (qualityEl) qualityEl.textContent = `${quality}%`;
    this.renderMeter($("quality-meter"), quality);

    const ipTypeLabel = $("ip-type-label");
    if (ipTypeLabel) {
      const types = { residential: "Residential", datacenter: "Datacenter", vpn: "VPN or proxy" };
      ipTypeLabel.textContent = types[this.state.ipType] || "Checking";
    }

    const dataEl = $("data-processed");
    if (dataEl) dataEl.textContent = `${(this.state.dataProcessedMB || 0).toFixed(1)} MB`;

    const uptimeEl = $("uptime");
    if (uptimeEl) uptimeEl.textContent = this.formatTime(Math.floor(this.state.uptimeSeconds || 0));

    const ipEl = $("ip-display");
    if (ipEl) ipEl.textContent = this.state.ipAddress || "Checking";

    const powerBtn = $("power-btn");
    const powerText = $("power-btn-text");
    if (powerBtn) powerBtn.className = connected ? "btn lg block" : "btn primary lg block";
    if (powerText) powerText.textContent = connected ? "Pause node" : "Start node";
  }
}

// Instantiate popup when DOM is ready
document.addEventListener("DOMContentLoaded", () => {
  new AetheronPopup();
});